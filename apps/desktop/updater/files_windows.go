package updater

import (
	"errors"
	"golang.org/x/sys/windows"
	"os"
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
	sd, err := windows.GetNamedSecurityInfo(dir, windows.SE_FILE_OBJECT, windows.OWNER_SECURITY_INFORMATION)
	if err != nil {
		return err
	}
	owner, _, err := sd.Owner()
	if err != nil || !owner.Equals(user.User.Sid) {
		return errors.New("storage")
	}
	acl, err := windows.SecurityDescriptorFromString("D:P(A;OICI;FA;;;" + user.User.Sid.String() + ")")
	if err != nil {
		return err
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
