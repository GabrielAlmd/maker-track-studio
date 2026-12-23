package updater

import (
	"crypto/rand"
	"errors"
	"io"
	"os"
	"unsafe"

	"golang.org/x/sys/windows"
)

// Create a new file relative to an already opened directory. No path supplied
// by the renderer and no existing file or reparse point is opened.
func createExportFile(dir windows.Handle, name string, access, share uint32, sd *windows.SECURITY_DESCRIPTOR) (windows.Handle, error) {
	ntName, err := windows.NewNTUnicodeString(name)
	if err != nil {
		return 0, err
	}
	attrs := windows.OBJECT_ATTRIBUTES{
		RootDirectory: dir, ObjectName: ntName, Attributes: windows.OBJ_CASE_INSENSITIVE | windows.OBJ_DONT_REPARSE,
		SecurityDescriptor: sd,
	}
	attrs.Length = uint32(unsafe.Sizeof(attrs))
	var handle windows.Handle
	err = windows.NtCreateFile(&handle, access, &attrs, &windows.IO_STATUS_BLOCK{}, nil,
		windows.FILE_ATTRIBUTE_NORMAL, share, windows.FILE_CREATE,
		windows.FILE_NON_DIRECTORY_FILE|windows.FILE_SYNCHRONOUS_IO_NONALERT|windows.FILE_OPEN_REPARSE_POINT, 0, 0)
	return handle, err
}

// Publish the exact file handle we checked, without opening a new path or
// replacing an existing destination. Restrict its DACL at creation and deny
// concurrent write/delete sharing through the rename, including in shared
// destinations. User-managed copies are not trusted for automatic execution.
func publishInstaller(root *os.Root, name string, input io.Reader, size int64, sum string) error {
	dir, err := root.Open(".")
	if err != nil {
		return errors.New("storage")
	}
	defer dir.Close()
	dirHandle := windows.Handle(dir.Fd())
	user, err := windows.GetCurrentProcessToken().GetTokenUser()
	if err != nil {
		return errors.New("storage")
	}
	sid := user.User.Sid.String()
	sd, err := windows.SecurityDescriptorFromString("O:" + sid + "D:P(A;;FA;;;" + sid + ")")
	if err != nil {
		return errors.New("storage")
	}
	tmp := ".maker-track-export-" + rand.Text() + ".tmp"
	handle, err := createExportFile(dirHandle, tmp, windows.FILE_GENERIC_WRITE|windows.DELETE,
		windows.FILE_SHARE_READ, sd)
	if err != nil {
		return errors.New("storage")
	}
	out := os.NewFile(uintptr(handle), tmp)
	published := false
	defer func() {
		if !published {
			// Discard only the file associated with this handle, never a path that
			// another process could have replaced.
			disposition := byte(1)
			_ = windows.NtSetInformationFile(handle, &windows.IO_STATUS_BLOCK{}, &disposition, 1, windows.FileDispositionInformation)
		}
		_ = out.Close()
	}()
	if err := copyInstaller(out, input, size, sum); err != nil {
		return err
	}

	// The named stream is on the exclusive temporary file; the directory
	// handle keeps all operations relative to the selected destination.
	zoneHandle, err := createExportFile(dirHandle, tmp+":Zone.Identifier", windows.FILE_GENERIC_WRITE,
		windows.FILE_SHARE_READ|windows.FILE_SHARE_WRITE|windows.FILE_SHARE_DELETE, nil)
	if err != nil {
		return errors.New("storage")
	}
	zone := os.NewFile(uintptr(zoneHandle), tmp+":Zone.Identifier")
	_, writeErr := zone.Write([]byte("[ZoneTransfer]\r\nZoneId=3\r\n"))
	syncErr := zone.Sync()
	closeErr := zone.Close()
	if writeErr != nil || syncErr != nil || closeErr != nil {
		return errors.New("storage")
	}

	// FILE_RENAME_INFORMATION: ReplaceIfExists is false. Use the actual open
	// handle rather than a name-based rename; target is relative to dirHandle.
	type renameInformation struct {
		ReplaceIfExists uint32
		RootDirectory   windows.Handle
		FileNameLength  uint32
		FileName        [260]uint16
	}
	filename, err := windows.UTF16FromString(name)
	if err != nil || len(filename) > 260 {
		return errors.New("storage")
	}
	rename := renameInformation{RootDirectory: dirHandle, FileNameLength: uint32((len(filename) - 1) * 2)}
	copy(rename.FileName[:], filename)
	err = windows.NtSetInformationFile(handle, &windows.IO_STATUS_BLOCK{}, (*byte)(unsafe.Pointer(&rename)),
		uint32(unsafe.Sizeof(rename)), windows.FileRenameInformation)
	if err != nil {
		if errors.Is(err, windows.STATUS_OBJECT_NAME_COLLISION) || errors.Is(err, windows.ERROR_ALREADY_EXISTS) {
			return errors.New("destination")
		}
		return errors.New("storage")
	}
	published = true
	return nil
}
