package updater

import (
	"archive/tar"
	"archive/zip"
	"compress/gzip"
	"encoding/binary"
	"errors"
	"io"
	"os"
	"strings"
)

// Inspect only the four files our packaging workflow emits, without extracting
// anything. Bound actual expanded bytes as well as archive header sizes.
func validateArchive(file *os.File, name string) error {
	win := strings.HasSuffix(name, ".zip")
	if !win && !strings.HasSuffix(name, ".tar.gz") {
		return nil
	}
	base := strings.TrimSuffix(strings.TrimSuffix(name, ".zip"), ".tar.gz")
	binary := "Maker Track Studio"
	if win {
		binary += ".exe"
	}
	expected := map[string]bool{base + "/" + binary: true, base + "/LICENSE": true, base + "/README.md": true, base + "/THIRD_PARTY_FONTS_OFL-1.1.txt": true}
	bad := errors.New("archive")
	remaining := int64(512 << 20)
	consume := func(path string, size int64, r io.Reader) error {
		if !expected[path] || size <= 0 || size > remaining {
			return bad
		}
		delete(expected, path)
		n, err := io.Copy(io.Discard, io.LimitReader(r, size+1))
		if err != nil || n != size {
			return bad
		}
		remaining -= n
		return nil
	}
	if win {
		info, err := file.Stat()
		if err != nil {
			return bad
		}
		if !boundedZipDirectory(file, info.Size()) {
			return bad
		}
		archive, err := zip.NewReader(file, info.Size())
		if err != nil || len(archive.File) > 5 {
			return bad
		}
		for _, entry := range archive.File {
			if entry.Mode().IsDir() && entry.Name == base+"/" && entry.UncompressedSize64 == 0 {
				continue
			}
			if !entry.Mode().IsRegular() || entry.UncompressedSize64 > uint64(remaining) {
				return bad
			}
			r, err := entry.Open()
			if err != nil {
				return bad
			}
			err = consume(entry.Name, int64(entry.UncompressedSize64), r)
			r.Close()
			if err != nil {
				return err
			}
		}
	} else {
		if _, err := file.Seek(0, 0); err != nil {
			return bad
		}
		gz, err := gzip.NewReader(file)
		if err != nil {
			return bad
		}
		defer gz.Close()
		stream := &io.LimitedReader{R: gz, N: remaining + (1 << 20)}
		archive := tar.NewReader(stream)
		for i := 0; ; i++ {
			entry, err := archive.Next()
			if err == io.EOF {
				break
			}
			if err != nil || i >= 5 {
				return bad
			}
			if entry.Typeflag == tar.TypeDir && strings.TrimSuffix(entry.Name, "/") == base {
				continue
			}
			if entry.Typeflag != tar.TypeReg || entry.Mode&07000 != 0 {
				return bad
			}
			if err := consume(entry.Name, entry.Size, archive); err != nil {
				return err
			}
		}
		// Consume permitted zero padding and verify gzip's trailing checksum.
		tail, err := bounded(stream, 64<<10)
		if err != nil || stream.N <= 0 {
			return bad
		}
		for _, b := range tail {
			if b != 0 {
				return bad
			}
		}
	}
	if len(expected) != 0 {
		return bad
	}
	return nil
}

// Our packages use a classic single-disk directory without an archive comment.
func boundedZipDirectory(file io.ReaderAt, size int64) bool {
	const footerSize = 22
	var footer [footerSize]byte
	if size < footerSize || size > maxPackage {
		return false
	}
	if _, err := file.ReadAt(footer[:], size-footerSize); err != nil {
		return false
	}
	u16 := binary.LittleEndian.Uint16
	u32 := binary.LittleEndian.Uint32
	entries := u16(footer[10:12])
	length := int64(u32(footer[12:16]))
	start := int64(u32(footer[16:20]))
	return u32(footer[:4]) == 0x06054b50 && u32(footer[4:8]) == 0 &&
		entries >= 4 && entries <= 5 && u16(footer[8:10]) == entries &&
		u16(footer[20:]) == 0 && length > 0 && length <= 16<<10 &&
		start+length == size-footerSize
}
