package main

import (
	"os/exec"
	"syscall"
	"unsafe"
)

const (
	nodeName   = "node.exe"
	tunnelName = "cloudflared.exe"
)

var (
	kernel32  = syscall.NewLazyDLL("kernel32.dll")
	createJob = kernel32.NewProc("CreateJobObjectW")
	setJob    = kernel32.NewProc("SetInformationJobObject")
	assignJob = kernel32.NewProc("AssignProcessToJobObject")
	job       = newJob()
)

type extendedLimits struct {
	processTime, jobTime int64
	flags                uint32
	minSet, maxSet       uintptr
	activeProcesses      uint32
	affinity             uintptr
	priority, scheduling uint32
	io                   [6]uint64
	memory               [4]uintptr
}

// Children in this job are killed when the launcher exits, even if the window is closed.
func newJob() uintptr {
	h, _, _ := createJob.Call(0, 0)
	info := extendedLimits{flags: 0x2000} // KILL_ON_JOB_CLOSE
	setJob.Call(h, 9, uintptr(unsafe.Pointer(&info)), unsafe.Sizeof(info))
	return h
}

func tie(pid int) {
	h, err := syscall.OpenProcess(0x0101, false, uint32(pid))
	if err != nil {
		return
	}
	defer syscall.CloseHandle(h)
	assignJob.Call(job, uintptr(h))
}

func openBrowser(url string) {
	exec.Command("rundll32", "url.dll,FileProtocolHandler", url).Start()
}
