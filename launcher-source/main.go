package main

import (
	"archive/zip"
	"bufio"
	"bytes"
	"crypto/sha256"
	_ "embed"
	"fmt"
	"io"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strings"
	"time"
)

//go:embed payload.zip
var payload []byte

var tunnelURL = regexp.MustCompile(`https://[a-z0-9]+(-[a-z0-9]+)+\.trycloudflare\.com`)

func main() {
	if err := run(); err != nil {
		fmt.Println("\nError:", err)
		fmt.Println("Press Enter to close.")
		bufio.NewReader(os.Stdin).ReadString('\n')
		os.Exit(1)
	}
}

// unpack extracts the embedded files once per build.
func unpack() (string, error) {
	base, err := os.UserCacheDir()
	if err != nil {
		return "", err
	}
	dir := filepath.Join(base, "FalseSignal", fmt.Sprintf("%x", sha256.Sum256(payload))[:12])
	marker := filepath.Join(dir, ".complete")
	if _, err := os.Stat(marker); err == nil {
		return dir, nil
	}
	fmt.Println("First run: unpacking game files (this can take a minute)...")
	z, err := zip.NewReader(bytes.NewReader(payload), int64(len(payload)))
	if err != nil {
		return "", err
	}
	for _, f := range z.File {
		if !filepath.IsLocal(f.Name) {
			return "", fmt.Errorf("bad path in package: %s", f.Name)
		}
		out := filepath.Join(dir, f.Name)
		if f.FileInfo().IsDir() {
			continue
		}
		if err := os.MkdirAll(filepath.Dir(out), 0o755); err != nil {
			return "", err
		}
		if err := extract(f, out); err != nil {
			return "", fmt.Errorf("unpacking %s (is the game already running?): %w", f.Name, err)
		}
	}
	return dir, os.WriteFile(marker, nil, 0o644)
}

func extract(f *zip.File, out string) error {
	in, err := f.Open()
	if err != nil {
		return err
	}
	defer in.Close()
	w, err := os.OpenFile(out, os.O_CREATE|os.O_TRUNC|os.O_WRONLY, 0o755)
	if err != nil {
		return err
	}
	if _, err := io.Copy(w, in); err != nil {
		w.Close()
		return err
	}
	return w.Close()
}

func freePort() (string, error) {
	for _, p := range []string{"3000", "0"} {
		l, err := net.Listen("tcp", "127.0.0.1:"+p)
		if err == nil {
			defer l.Close()
			_, port, err := net.SplitHostPort(l.Addr().String())
			return port, err
		}
	}
	return "", fmt.Errorf("no free network port")
}

func run() error {
	fmt.Println("False Signal - keep this window open while you play. Close it to stop.")
	dir, err := unpack()
	if err != nil {
		return err
	}
	port, err := freePort()
	if err != nil {
		return err
	}
	local := "http://127.0.0.1:" + port

	server := exec.Command(filepath.Join(dir, nodeName), "server.js")
	server.Dir = filepath.Join(dir, "app")
	server.Env = append(os.Environ(), "PORT="+port, "HOST=127.0.0.1")
	server.Stdout, server.Stderr = os.Stdout, os.Stderr
	if err := server.Start(); err != nil {
		return fmt.Errorf("could not start the game server: %w", err)
	}
	defer server.Process.Kill()
	tie(server.Process.Pid)
	serverDone := make(chan error, 1)
	go func() { serverDone <- server.Wait() }()

	client := http.Client{Timeout: time.Second}
	for i := 0; ; i++ {
		if res, err := client.Get(local + "/healthz"); err == nil {
			res.Body.Close()
			if res.StatusCode == 200 {
				break
			}
		}
		if i > 120 {
			return fmt.Errorf("the game server did not start in time")
		}
		select {
		case err := <-serverDone:
			return fmt.Errorf("the game server stopped: %v", err)
		case <-time.After(500 * time.Millisecond):
		}
	}

	fmt.Println("Opening a public tunnel...")
	url, stop, err := tunnel(dir, local)
	if err != nil {
		fmt.Println("\nTunnel failed:", err)
		fmt.Println("You can still play on this PC at", local)
		fmt.Println("Details:", filepath.Join(dir, "tunnel.log"))
		openBrowser(local)
	} else {
		defer stop()
		fmt.Printf("\n========================================\n SHARE THIS LINK:\n %s\n========================================\n\n", url)
		// A new hostname needs a moment before DNS resolves it.
		time.Sleep(6 * time.Second)
		openBrowser(url)
		fmt.Println("If the page does not load, wait a few seconds and refresh.")
	}
	return <-serverDone
}

func tunnel(dir, local string) (string, func(), error) {
	// An empty config stops an existing ~/.cloudflared setup from taking over.
	cfg := filepath.Join(dir, "tunnel.yml")
	if err := os.WriteFile(cfg, []byte("no-autoupdate: true\n"), 0o644); err != nil {
		return "", nil, err
	}
	log, err := os.Create(filepath.Join(dir, "tunnel.log"))
	if err != nil {
		return "", nil, err
	}
	cmd := exec.Command(filepath.Join(dir, tunnelName), "tunnel", "--config", cfg, "--url", local)
	r, w := io.Pipe()
	cmd.Stdout, cmd.Stderr = w, w
	if err := cmd.Start(); err != nil {
		return "", nil, err
	}
	tie(cmd.Process.Pid)
	stop := func() { cmd.Process.Kill() }
	ready := make(chan string, 1)
	exited := make(chan struct{})
	go func() { cmd.Wait(); w.Close() }()
	go func() {
		defer close(exited)
		s := bufio.NewScanner(r)
		url, sent := "", false
		for s.Scan() {
			line := s.Text()
			fmt.Fprintln(log, line)
			if m := tunnelURL.FindString(line); m != "" {
				url = m
			}
			if !sent && url != "" && strings.Contains(line, "Registered tunnel connection") {
				ready <- url
				sent = true
			}
		}
		io.Copy(io.Discard, r)
	}()
	select {
	case u := <-ready:
		return u, stop, nil
	case <-exited:
		return "", nil, fmt.Errorf("cloudflared stopped")
	case <-time.After(60 * time.Second):
		stop()
		return "", nil, fmt.Errorf("timed out (check your internet or firewall)")
	}
}
