package handlers_test

import (
	"bytes"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
	"time"

	"github.com/GabrielAlmd/maker-track-studio/apps/api/inventory"
	"github.com/GabrielAlmd/maker-track-studio/apps/api/models"
	"github.com/GabrielAlmd/maker-track-studio/apps/api/modules/sales/budget"
	"github.com/GabrielAlmd/maker-track-studio/apps/api/routes"
	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"gorm.io/driver/sqlite"
	"gorm.io/gorm"
)

func setBusinessEnabled(t *testing.T, router http.Handler, enabled bool) {
	t.Helper()
	legacyOrderRequest[apiResponse](t, router, "PUT", "/features", map[string]bool{"sales_orders": enabled}, 200)
}

func issueDeclineFixture(t *testing.T, router *gin.Engine) (budget.ProposalCommand, budget.Proposal, string) {
	t.Helper()
	request, _ := seedProposal(t, router)
	draft := businessRequest[budget.Proposal](t, router, "POST", businessProposals, request, 201)
	path := businessProposals + "/" + draft.ID.String()
	issued := businessRequest[budget.Proposal](t, router, "POST", path+"/issue", budget.Command{
		OperationID: uuid.New(), ExpectedRevision: draft.Revision,
	}, 200)
	return request, issued, path
}

func TestBusinessProposalDeclineBUS_D2(t *testing.T) {
	router, _ := setupDesktopTestRouter(t)
	setBusinessEnabled(t, router, true)
	_, issued, path := issueDeclineFixture(t, router)
	decline := performRequest(t, router, "POST", path+"/decline", map[string]any{
		"operation_id": uuid.New(), "expected_revision": issued.Revision, "reason": "Customer chose a different option",
	})
	accept := performRequest(t, router, "POST", businessOrders, budget.ConfirmationCommand{
		Command: budget.Command{OperationID: uuid.New()}, ProposalID: issued.ID, ProposalRevision: issued.Revision,
	})
	if decline.Code != 200 || accept.Code != 409 {
		t.Fatalf("BUS-D2: decline returned %d (want 200), then acceptance returned %d (want 409)", decline.Code, accept.Code)
	}
}

type declineDetail struct {
	budget.ProposalView
	Status  string                  `json:"status"`
	Decline *budget.ProposalDecline `json:"decline"`
}

func TestBusinessProposalDeclinePreservesCommercialHistoryAndRestores(t *testing.T) {
	router, db, printer := setupTestRouterWithDefaultPrinter(t)
	setBusinessEnabled(t, router, true)
	_, product, _ := createSalesOrderReferences(t, db)
	order := confirmedProductionOrder(t, router, product.ID)
	orderPath := businessOrders + "/" + order.ID.String()
	businessRequest[budget.FinanceEntry](t, router, "POST", orderPath+"/finance", budget.FinanceCommand{
		Command:      budget.Command{OperationID: uuid.New()},
		FinanceInput: budget.FinanceInput{Kind: "payment", Reference: "Sample deposit", Date: "2026-01-01", AmountCents: 25},
	}, 200)
	production, job := planProduction(t, router, printer.ID, []models.PrintRunItem{{ModelID: &product.ID, Planned: 10}})
	completeProduction(t, router, production, job.ID, func(item *models.PrintRunItem) { item.Accepted, item.Attempted = 10, 10 })
	_, issued, path := issueDeclineFixture(t, router)
	documentPath := path + "/document?revision=2"
	pdfPath := path + "/document/pdf?revision=2&language=pt-PT"
	getBytes := func(r http.Handler, path string) []byte {
		t.Helper()
		response := performRequest(t, r, "GET", path, nil)
		if response.Code != 200 {
			t.Fatalf("GET %s: %d %s", path, response.Code, response.Body.String())
		}
		return response.Body.Bytes()
	}
	beforeDocument, beforePDF := getBytes(router, documentPath), getBytes(router, pdfPath)
	beforeOrder := getSalesOrderDTO(t, router, order.ID)
	beforeFinance := getBytes(router, orderPath+"/finance")
	target, targetDB := setupDesktopTestRouter(t)
	restore := func(archive []byte, status int) {
		t.Helper()
		result := performMultipartFileRequest(t, target, "POST", "/desktop-data/import", "file", "sample.zip", archive)
		if result.Code != status {
			t.Fatalf("restore returned %d (want %d): %s", result.Code, status, result.Body.String())
		}
	}
	if err := db.Migrator().DropTable(&budget.ProposalDecline{}); err != nil {
		t.Fatal(err)
	}
	legacy := getBytes(router, "/desktop-data/export")
	restore(legacy, 400)
	restore(rewriteBackupSchemaVersion(t, legacy, 26), 200)
	if detail := businessRequest[declineDetail](t, target, "GET", path, nil, 200); detail.Status != "issued" ||
		detail.Decline != nil || !reflect.DeepEqual(detail.Proposal, issued) {
		t.Fatalf("legacy backup changed an issued proposal: %+v", detail)
	}
	if err := db.AutoMigrate(&budget.ProposalDecline{}); err != nil {
		t.Fatal(err)
	}
	var beforeMovements []inventory.Movement
	if err := db.Order("operation_id").Find(&beforeMovements).Error; err != nil || len(beforeMovements) == 0 {
		t.Fatalf("seeded stock movements: %v, %v", beforeMovements, err)
	}
	command := budget.DeclineCommand{Command: budget.Command{OperationID: uuid.New(), ExpectedRevision: issued.Revision}, Reason: "  O cliente alterou o pedido  "}
	start := time.Now().UTC()
	event := businessRequest[budget.ProposalDecline](t, router, "POST", path+"/decline", command, 200)
	if event.ID != issued.ID || event.Revision != issued.Revision || event.Reason != strings.TrimSpace(command.Reason) ||
		event.DeclinedAt.Before(start) || event.DeclinedAt.After(time.Now()) {
		t.Fatalf("unexpected decline event: %+v", event)
	}
	check := func(r http.Handler) {
		t.Helper()
		detail := businessRequest[declineDetail](t, r, "GET", path, nil, 200)
		if detail.Status != "declined" || !reflect.DeepEqual(detail.Decline, &event) || !reflect.DeepEqual(detail.Proposal, issued) {
			t.Fatalf("proposal or decline changed: %+v", detail)
		}
		for _, summaryPath := range []string{businessProposals, path + "/revisions"} {
			history := businessRequest[struct {
				Items []struct {
					ID            uuid.UUID
					Revision      int64
					DeclinedAt    *time.Time `json:"declined_at"`
					DeclineReason string     `json:"decline_reason"`
				}
			}](t, r, "GET", summaryPath, nil, 200)
			found := false
			for _, row := range history.Items {
				if row.ID == event.ID && row.Revision == event.Revision {
					found = row.DeclinedAt != nil && row.DeclinedAt.Equal(event.DeclinedAt) && row.DeclineReason == event.Reason
				}
			}
			if !found {
				t.Fatalf("decline missing from %s: %+v", summaryPath, history)
			}
		}
		if !bytes.Equal(getBytes(r, documentPath), beforeDocument) || !bytes.Equal(getBytes(r, pdfPath), beforePDF) {
			t.Fatal("decline changed issued commercial terms or PDF bytes")
		}
		replay := businessRequest[budget.ProposalDecline](t, r, "POST", path+"/decline", command, 200)
		if !reflect.DeepEqual(replay, event) {
			t.Fatalf("replayed event changed: %+v", replay)
		}
	}
	check(router)
	conflicting := command
	conflicting.Reason = "Different reason"
	assertDeclineProblem(t, performRequest(t, router, "POST", path+"/decline", conflicting), 409, "operation_conflict")
	businessRequest[apiResponse](t, router, "POST", businessOrders, budget.ConfirmationCommand{
		Command: budget.Command{OperationID: uuid.New()}, ProposalID: issued.ID, ProposalRevision: issued.Revision,
	}, 409)
	var afterMovements []inventory.Movement
	if err := db.Order("operation_id").Find(&afterMovements).Error; err != nil || !reflect.DeepEqual(beforeMovements, afterMovements) {
		t.Fatalf("decline changed stock movements or reservations: %v", err)
	}
	if !reflect.DeepEqual(getSalesOrderDTO(t, router, order.ID), beforeOrder) || !bytes.Equal(getBytes(router, orderPath+"/finance"), beforeFinance) {
		t.Fatal("decline changed an existing order or finance")
	}
	assertSalesOrderCounts(t, db, 1, int64(len(order.Items)))
	var financeCount int64
	if err := db.Model(&budget.FinanceEntry{}).Count(&financeCount).Error; err != nil || financeCount != 1 {
		t.Fatalf("decline created a financial entry: %d, %v", financeCount, err)
	}

	archive := getBytes(router, "/desktop-data/export")
	restore(archive, 200)
	check(target)
	restore(rewriteBackupSchemaVersion(t, archive, 26), 400)
	if err := db.Model(&budget.ProposalDecline{}).Where("id = ? AND revision = ?", issued.ID, issued.Revision).
		Update("reason", "Modified after recording").Error; err != nil {
		t.Fatal(err)
	}
	restore(getBytes(router, "/desktop-data/export"), 400)
	check(target)
	var integrity string
	if err := targetDB.Raw("PRAGMA integrity_check").Scan(&integrity).Error; err != nil || integrity != "ok" {
		t.Fatalf("restored SQLite integrity: %s (%v)", integrity, err)
	}
}

func assertDeclineProblem(t *testing.T, response *httptest.ResponseRecorder, status int, code string) {
	t.Helper()
	var problem struct {
		Error struct{ Code string }
	}
	decodeBody(t, response, &problem)
	if response.Code != status || problem.Error.Code != code {
		t.Fatalf("expected %d / %s, got %d: %s", status, code, response.Code, response.Body.String())
	}
}

func TestBusinessProposalDeclineTransitionsAndRollback(t *testing.T) {
	router, db := setupDesktopTestRouter(t)
	request, issued, path := issueDeclineFixture(t, router)
	command := budget.DeclineCommand{Command: budget.Command{OperationID: uuid.New(), ExpectedRevision: issued.Revision}, Reason: "Sample rejection"}
	post := func(input any, status int, code string) {
		t.Helper()
		assertDeclineProblem(t, performRequest(t, router, "POST", path+"/decline", input), status, code)
	}
	setBusinessEnabled(t, router, false)
	post(command, 409, "business_disabled")
	setBusinessEnabled(t, router, true)
	for _, reason := range []string{"", "\t\u00a0", strings.Repeat("a", 501), "before\x00after"} {
		invalid := command
		invalid.Reason = reason
		post(invalid, 400, "invalid_field")
	}
	post(map[string]any{"operation_id": command.OperationID, "expected_revision": issued.Revision, "reason": command.Reason, "declined_at": time.Now()}, 400, "invalid_field")
	draft, stale := command, command
	draft.ExpectedRevision, stale.ExpectedRevision = 1, 999
	post(draft, 409, "ineligible_revision")
	post(stale, 409, "stale_revision")
	if err := db.Exec("UPDATE business_proposals SET issued_at = ? WHERE id = ? AND revision = 2",
		time.Now().Add(time.Hour), issued.ID).Error; err != nil {
		t.Fatal(err)
	}
	post(command, 409, "proposal_clock_conflict")
	if err := db.Exec("UPDATE business_proposals SET issued_at = ? WHERE id = ? AND revision = 2", issued.IssuedAt, issued.ID).Error; err != nil {
		t.Fatal(err)
	}
	if err := db.Exec("UPDATE business_proposals SET terms=json_set(terms,'$.valid_until','2000-01-01') WHERE id=? AND revision=2", issued.ID).Error; err != nil {
		t.Fatal(err)
	}
	post(command, 409, "ineligible_revision")
	if err := db.Exec("UPDATE business_proposals SET terms=json_set(terms,'$.valid_until',?) WHERE id=? AND revision=2",
		issued.Terms.ValidUntil, issued.ID).Error; err != nil {
		t.Fatal(err)
	}
	// Fail after the event insert, at the receipt update in the same transaction.
	if err := db.Exec(`CREATE TRIGGER fail_decline_receipt BEFORE UPDATE ON business_budget_operations
		WHEN NEW.resource = 'proposal_decline' BEGIN SELECT RAISE(ABORT, 'private failure detail'); END`).Error; err != nil {
		t.Fatal(err)
	}
	failed := performRequest(t, router, "POST", path+"/decline", command)
	if failed.Code != 500 || strings.Contains(failed.Body.String(), "private failure detail") {
		t.Fatalf("unexpected failure: %d %s", failed.Code, failed.Body.String())
	}
	detail := businessRequest[declineDetail](t, router, "GET", path, nil, 200)
	if detail.Status != "issued" || detail.Decline != nil {
		t.Fatalf("rolled-back decline is visible: %+v", detail)
	}
	var receipts int64
	if err := db.Table("business_budget_operations").Where("id = ?", command.OperationID).Count(&receipts).Error; err != nil || receipts != 0 {
		t.Fatalf("rolled-back receipt: %d, %v", receipts, err)
	}
	if err := db.Exec("DROP TRIGGER fail_decline_receipt").Error; err != nil {
		t.Fatal(err)
	}
	// A replacement draft leaves the last issued revision eligible.
	request.Command = budget.Command{OperationID: uuid.New(), ExpectedRevision: issued.Revision}
	replacement := businessRequest[budget.Proposal](t, router, "PUT", path, request, 200)
	event := businessRequest[budget.ProposalDecline](t, router, "POST", path+"/decline", command, 200)
	repeat := command
	repeat.OperationID = uuid.New()
	post(repeat, 409, "proposal_declined")
	reissued := businessRequest[budget.Proposal](t, router, "POST", path+"/issue", budget.Command{
		OperationID: uuid.New(), ExpectedRevision: replacement.Revision,
	}, 200)
	if reissued.SupersedesRevision != issued.Revision {
		t.Fatalf("lost revision lineage: %+v", reissued)
	}
	if replay := businessRequest[budget.ProposalDecline](t, router, "POST", path+"/decline", command, 200); !reflect.DeepEqual(replay, event) {
		t.Fatalf("retry after later issuance changed the result: %+v", replay)
	}
	post(repeat, 409, "proposal_declined")
	confirmation := budget.ConfirmationCommand{Command: budget.Command{OperationID: uuid.New()}, ProposalID: issued.ID, ProposalRevision: issued.Revision}
	assertDeclineProblem(t, performRequest(t, router, "POST", businessOrders, confirmation), 409, "proposal_declined")
	confirmation.ProposalRevision = reissued.Revision
	order := businessRequest[budget.OrderRevision](t, router, "POST", businessOrders, confirmation, 201)
	repeat.ExpectedRevision = reissued.Revision
	post(repeat, 409, "already_confirmed")
	if replay := businessRequest[budget.OrderRevision](t, router, "POST", businessOrders, confirmation, 201); !reflect.DeepEqual(replay, order) {
		t.Fatalf("decline attempt changed confirmed order receipt: %+v", replay)
	}

	request, issued, path = issueDeclineFixture(t, router)
	request.Command = budget.Command{OperationID: uuid.New(), ExpectedRevision: issued.Revision}
	replacement = businessRequest[budget.Proposal](t, router, "PUT", path, request, 200)
	businessRequest[budget.Proposal](t, router, "POST", path+"/issue", budget.Command{
		OperationID: uuid.New(), ExpectedRevision: replacement.Revision,
	}, 200)
	repeat.ExpectedRevision = issued.Revision
	post(repeat, 409, "superseded")
}

func TestBusinessProposalDeclineCompetesWithConfirmation(t *testing.T) {
	// Use independent connections to a file-backed SQLite workspace so the
	// first operation's SQL write, rather than a single connection, arbitrates.
	router, seedDB := setupDesktopTestRouter(t)
	setBusinessEnabled(t, router, true)
	filename := filepath.Join(t.TempDir(), "competition.db")
	if err := seedDB.Exec("VACUUM INTO ?", filename).Error; err != nil {
		t.Fatal(err)
	}
	open := func() (*gin.Engine, *gorm.DB) {
		db, err := gorm.Open(sqlite.Open(filename+"?_busy_timeout=5000"), &gorm.Config{})
		if err != nil {
			t.Fatal(err)
		}
		connection, err := db.DB()
		if err != nil {
			t.Fatal(err)
		}
		t.Cleanup(func() {
			if err := connection.Close(); err != nil {
				t.Error(err)
			}
		})
		r := gin.New()
		routes.RegisterRoutes(r, db)
		return r, db
	}
	declineRouter, db := open()
	confirmRouter, _ := open()
	var orders, declines int64
	for range 8 {
		_, issued, path := issueDeclineFixture(t, declineRouter)
		command := budget.DeclineCommand{Command: budget.Command{OperationID: uuid.New(), ExpectedRevision: issued.Revision}, Reason: "Sample decline"}
		confirmation := budget.ConfirmationCommand{Command: budget.Command{OperationID: uuid.New()}, ProposalID: issued.ID, ProposalRevision: issued.Revision}
		start := make(chan struct{})
		declined, confirmed := make(chan *httptest.ResponseRecorder, 1), make(chan *httptest.ResponseRecorder, 1)
		go func() {
			<-start
			declined <- performRequest(t, declineRouter, "POST", path+"/decline", command)
		}()
		go func() {
			<-start
			confirmed <- performRequest(t, confirmRouter, "POST", businessOrders, confirmation)
		}()
		close(start)
		decline, confirm := <-declined, <-confirmed
		switch {
		case decline.Code == 200:
			declines++
			assertDeclineProblem(t, confirm, 409, "proposal_declined")
		case confirm.Code == 201:
			orders++
			assertDeclineProblem(t, decline, 409, "already_confirmed")
		default:
			t.Fatalf("neither action committed: decline %d %s, confirm %d %s", decline.Code, decline.Body.String(), confirm.Code, confirm.Body.String())
		}
		var count int64
		if err := db.Table("business_budget_operations").Where("id IN ?", []uuid.UUID{command.OperationID, confirmation.OperationID}).Count(&count).Error; err != nil || count != 1 {
			t.Fatalf("expected one operation receipt, got %d (%v)", count, err)
		}
	}
	assertSalesOrderCounts(t, db, orders, 2*orders)
	var count int64
	if err := db.Model(&budget.ProposalDecline{}).Count(&count).Error; err != nil || count != declines {
		t.Fatalf("unexpected count of committed declines: %d (%v)", count, err)
	}
}
