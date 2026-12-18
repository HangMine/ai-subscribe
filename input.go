package main

import (
	"context"
	"crypto/rand"
	"crypto/subtle"
	_ "embed"
	"errors"
	"io"
	"net"
	"net/http"
	"os"
	"strings"
	"sync/atomic"
	"time"
)

//go:embed ui/key.html
var keyPage []byte

var errCancel = errors.New("已取消，本次没有切换配置。")
var errBadKey = errors.New("请输入中转站的 API Key，检查是否有空格或漏复制。")
var errFallback = errors.New("无法打开本机页面")

func validateKey(key string) (string, error) {
	key = strings.TrimSpace(key)
	if len(key) < 8 || len(key) > 2048 {
		return "", errBadKey
	}
	for _, v := range key {
		if v < 33 || v > 126 {
			return "", errBadKey
		}
	}
	return key, nil
}

type answer struct {
	key string
	err error
}

func handler(origin, token string, out chan<- answer) http.Handler {
	var used atomic.Bool
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("Referrer-Policy", "no-referrer")
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
		if "http://"+r.Host != origin || r.URL.RawQuery != "" {
			w.WriteHeader(403)
			return
		}
		if r.Method == "GET" && r.URL.Path == "/" {
			w.Header().Set("Content-Type", "text/html; charset=utf-8")
			_, _ = w.Write(keyPage)
			return
		}
		if r.Method != "POST" || r.Header.Get("Origin") != origin ||
			subtle.ConstantTimeCompare([]byte(r.Header.Get("X-KIKI-Once")), []byte(token)) != 1 {
			w.WriteHeader(403)
			return
		}
		var a answer
		switch r.URL.Path {
		case "/save":
			b, e := io.ReadAll(http.MaxBytesReader(w, r.Body, 2050))
			a.key, a.err = validateKey(string(b))
			if e != nil || a.err != nil {
				w.WriteHeader(400)
				return
			}
		case "/cancel":
			a.err = errCancel
		case "/dialog":
			a.err = errFallback
		default:
			w.WriteHeader(404)
			return
		}
		if !used.CompareAndSwap(false, true) {
			w.WriteHeader(410)
			return
		}
		w.WriteHeader(204)
		out <- a
	})
}

func webKey() (string, error) {
	l, err := net.Listen("tcp4", "127.0.0.1:0")
	if err != nil {
		return "", errFallback
	}
	origin := "http://" + l.Addr().String()
	token := rand.Text()
	out := make(chan answer, 1)
	srv := &http.Server{Handler: handler(origin, token, out), ReadTimeout: 5 * time.Second, WriteTimeout: 5 * time.Second, IdleTimeout: 8 * time.Second, MaxHeaderBytes: 8192}
	go func() { _ = srv.Serve(l) }()
	defer func() {
		ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
		defer cancel()
		_ = srv.Shutdown(ctx)
		_ = srv.Close()
	}()
	if openURL(origin+"/#"+token) != nil {
		return "", errFallback
	}
	select {
	case a := <-out:
		return a.key, a.err
	case <-time.After(5 * time.Minute):
		return "", errFallback
	}
}

// The host supplies a private file or a pipe. Never take a raw key from argv.
func input(file string) (string, error) {
	if file != "" {
		f := os.Stdin
		if file != "-" {
			var err error
			f, err = os.Open(file)
			if err != nil {
				return "", errors.New("无法读取客户端的私密输入。")
			}
			defer f.Close()
		}
		if info, e := f.Stat(); e != nil || (info.Mode()&os.ModeCharDevice) != 0 {
			return "", errBadKey
		}
		b, e := io.ReadAll(io.LimitReader(f, 2051))
		if e != nil || len(b) > 2050 {
			return "", errBadKey
		}
		return validateKey(string(b))
	}
	key, err := webKey()
	if err == errFallback {
		return passwordDialog()
	}
	return key, err
}
