package updater

import (
	"errors"
	"os"
	"unsafe"

	"golang.org/x/sys/windows"
)

func freeSpace(dir string, size int64) error {
	p, err := windows.UTF16PtrFromString(dir)
	if err != nil {
		return err
	}
	var avail uint64
	if err = windows.GetDiskFreeSpaceEx(p, &avail, nil, nil); err != nil {
		return err
	}
	if avail < uint64(size)+(1<<20) {
		return errors.New("space")
	}
	return nil
}
func secureDirectory(dir string) error {
	user, err := windows.GetCurrentProcessToken().GetTokenUser()
	if err != nil {
		return err
	}
	// Elevated Windows tokens may default new objects' owner to the
	// Administrators group. Assign the actual user and private inheritable
	// DACL at creation, before staging any settings or downloads.
	sid := user.User.Sid.String()
	acl, err := windows.SecurityDescriptorFromString("O:" + sid + "D:P(A;OICI;FA;;;" + sid + ")")
	if err != nil {
		return err
	}
	name, err := windows.UTF16PtrFromString(dir)
	if err != nil {
		return err
	}
	attrs := windows.SecurityAttributes{SecurityDescriptor: acl}
	attrs.Length = uint32(unsafe.Sizeof(attrs))
	if err = windows.CreateDirectory(name, &attrs); err == nil {
		return nil
	}
	if !errors.Is(err, windows.ERROR_ALREADY_EXISTS) {
		return err
	}
	sd, err := windows.GetNamedSecurityInfo(dir, windows.SE_FILE_OBJECT, windows.OWNER_SECURITY_INFORMATION)
	if err != nil {
		return err
	}
	owner, _, err := sd.Owner()
	if err != nil || !owner.Equals(user.User.Sid) {
		return errors.New("storage")
	}
	dacl, _, err := acl.DACL()
	if err != nil {
		return err
	}
	return windows.SetNamedSecurityInfo(dir, windows.SE_FILE_OBJECT, windows.PROTECTED_DACL_SECURITY_INFORMATION|windows.DACL_SECURITY_INFORMATION, nil, nil, dacl, nil)
}
func markInternet(path string) error {
	if err := os.WriteFile(path+":Zone.Identifier", []byte("[ZoneTransfer]\r\nZoneId=3\r\n"), 0600); err != nil {
		return errors.New("storage")
	}
	return nil
}

func lockSession(f *os.File) error {
	return windows.LockFileEx(windows.Handle(f.Fd()), windows.LOCKFILE_EXCLUSIVE_LOCK|windows.LOCKFILE_FAIL_IMMEDIATELY, 0, 1, 0, &windows.Overlapped{})
}
func syncDir(string) error { return nil }
