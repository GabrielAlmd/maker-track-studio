package main

import "golang.org/x/sys/windows"

func updateDownloadsDirectory() string {
	path, _ := windows.KnownFolderPath(windows.FOLDERID_Downloads, 0)
	return path
}
