//go:build !windows

package main

import "fmt"

const (
	nodeName   = "node"
	tunnelName = "cloudflared"
)

func tie(int)              {}
func openBrowser(u string) { fmt.Println("open", u) }
