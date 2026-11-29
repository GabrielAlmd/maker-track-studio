package main

import (
	"context"

	"github.com/wailsapp/wails/v2/pkg/runtime"
)

// SetWorkflowDraftDirty records only the current window's unsaved state. Form
// data stays inside the WebView and is never sent to the Desktop bridge.
func (a *App) SetWorkflowDraftDirty(dirty bool) {
	a.mu.Lock()
	defer a.mu.Unlock()
	a.workflowDraftDirty = dirty
}

func (a *App) beforeClose(ctx context.Context) bool {
	a.mu.Lock()
	dirty := a.workflowDraftDirty
	a.mu.Unlock()
	if !dirty {
		return false
	}
	title := "Unsaved changes"
	message := "Close Maker Track Studio? Changes without a local draft will be lost."
	if preference := a.GetLocalePreference(); preference.Locale == "pt-PT" {
		title = "Alterações por guardar"
		message = "Fechar o Maker Track Studio? As alterações sem rascunho local serão perdidas."
	}
	answer, err := runtime.MessageDialog(ctx, runtime.MessageDialogOptions{
		Type: runtime.QuestionDialog, Title: title, Message: message,
		Buttons: []string{"Yes", "No"}, DefaultButton: "No", CancelButton: "No",
	})
	return err != nil || answer != "Yes"
}
