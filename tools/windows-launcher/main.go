// SynoptikLauncher — Windows launcher for 26063: Pozivnoy "Sinoptik".
// This is an open-source convenience launcher, not a bundled game.
// It runs the existing Node.js API and Vite frontend from the user's local checkout.
package main

import (
	"bufio"
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"os"
	"os/exec"
	"os/signal"
	"path/filepath"
	"regexp"
	"runtime"
	"strings"
	"sync"
	"time"
)

const (
	gameRepo     = "https://github.com/f2re/synopsis_game.git"
	webURL       = "http://127.0.0.1:5173"
	serverURL    = "http://127.0.0.1:8787/api/health"
	requiredPnpm = "10.34.8"
)

var version = "1.0.0"
var input = bufio.NewReader(os.Stdin)

func main() {
	if runtime.GOOS != "windows" {
		fmt.Println("Эта программа предназначена для Windows 11 (64-разрядная версия).")
		return
	}
	fmt.Println("==========================================================")
	fmt.Println("  26063: Позывной «Синоптик» — быстрый запуск")
	fmt.Println("==========================================================")
	fmt.Printf("Версия лаунчера: %s\n\n", version)

	if err := run(); err != nil {
		fmt.Printf("\nНе удалось запустить игру: %v\n\n", err)
		fmt.Println("Подсказка: проверьте наличие Node.js 22, доступ в интернет и папку проекта.")
		fmt.Println("Файлы игры и ваши сохранения не удалены.")
		waitEnter("Нажмите Enter, чтобы закрыть окно...")
	}
}

func run() error {
	exe, err := os.Executable()
	if err != nil {
		return fmt.Errorf("не удалось определить расположение лаунчера: %w", err)
	}
	exeDir := filepath.Dir(exe)
	root, err := locateProject(exeDir)
	if err != nil {
		return err
	}
	fmt.Printf("Папка игры: %s\n", root)

	nodeExe, err := exec.LookPath("node.exe")
	if err != nil {
		return errors.New("Node.js не найден. Установите Node.js 22 LTS с https://nodejs.org/ и перезапустите лаунчер")
	}
	nodeOut, err := exec.Command(nodeExe, "--version").CombinedOutput()
	if err != nil {
		return fmt.Errorf("не удалось проверить Node.js: %w", err)
	}
	if !supportedNodeVersion(strings.TrimSpace(string(nodeOut))) {
		return fmt.Errorf("требуется Node.js >=20.19.0 (предпочтительно 22); обнаружен %s", strings.TrimSpace(string(nodeOut)))
	}
	fmt.Printf("Node.js: %s\n", strings.TrimSpace(string(nodeOut)))

	if gameRunningAlready() {
		fmt.Println("Сервер и сайт игры уже запущены. Открываю существующий сеанс.")
		return openBrowser(webURL)
	}
	if tcpPortBusy("127.0.0.1:8787") || tcpPortBusy("127.0.0.1:5173") {
		return errors.New("порт 8787 или 5173 занят другой программой/частично запущенной игрой; остановите старый процесс и повторите запуск")
	}

	// Do not download/install anything if a previously bootstrapped project is ready.
	if !dependenciesPresent(root) {
		fmt.Println("\nПервый запуск: требуются пакеты проекта (интернет нужен только для установки).")
		if !yesNo("Установить необходимые зависимости игры сейчас? [Д/н]: ", true) {
			return errors.New("установка отменена пользователем")
		}
		if err := installDependencies(root); err != nil {
			return err
		}
	} else {
		fmt.Println("Зависимости игры уже найдены.")
	}

	fmt.Println("\nСобираю серверную часть...")
	compile := exec.Command(nodeExe, filepath.Join(root, "apps", "server", "node_modules", "typescript", "bin", "tsc"), "-p", filepath.Join(root, "apps", "server", "tsconfig.json"))
	compile.Dir = root
	compile.Stdout = os.Stdout
	compile.Stderr = os.Stderr
	if err := compile.Run(); err != nil {
		return fmt.Errorf("TypeScript-сборка сервера завершилась с ошибкой: %w", err)
	}

	server := exec.Command(nodeExe, filepath.Join(root, "apps", "server", "dist", "index.js"))
	server.Dir = filepath.Join(root, "apps", "server")
	server.Stdout = os.Stdout
	server.Stderr = os.Stderr
	server.Stdin = nil
	// By default the game is intentionally reachable only from this computer.
	server.Env = append(os.Environ(), "API_BIND=127.0.0.1", "API_PORT=8787")
	if err := server.Start(); err != nil {
		return fmt.Errorf("не удалось запустить игровой сервер: %w", err)
	}

	web := exec.Command(nodeExe, filepath.Join(root, "apps", "web", "node_modules", "vite", "bin", "vite.js"), "--host", "127.0.0.1", "--port", "5173", "--strictPort")
	web.Dir = filepath.Join(root, "apps", "web")
	web.Stdout = os.Stdout
	web.Stderr = os.Stderr
	web.Stdin = nil
	if err := web.Start(); err != nil {
		stopProcessTree(server)
		return fmt.Errorf("не удалось запустить веб-интерфейс: %w", err)
	}
	var once sync.Once
	shutdown := func() {
		once.Do(func() {
			fmt.Println("\nОстанавливаю локальные процессы игры...")
			stopProcessTree(web)
			stopProcessTree(server)
		})
	}
	defer shutdown()

	exited := make(chan string, 2)
	go func() { exited <- fmt.Sprintf("сервер: %v", server.Wait()) }()
	go func() { exited <- fmt.Sprintf("веб-клиент: %v", web.Wait()) }()
	signals := make(chan os.Signal, 1)
	signal.Notify(signals, os.Interrupt)
	defer signal.Stop(signals)

	fmt.Println("Запускаю игровой сервер и веб-клиент...")
	deadline := time.NewTimer(120 * time.Second)
	ticker := time.NewTicker(700 * time.Millisecond)
	defer deadline.Stop()
	defer ticker.Stop()
	for {
		if gameRunningAlready() {
			break
		}
		select {
		case failure := <-exited:
			return fmt.Errorf("процесс завершился до запуска игры (%s)", failure)
		case <-signals:
			return errors.New("запуск отменён пользователем")
		case <-deadline.C:
			return errors.New("сервер или страница не ответили на локальных портах 8787/5173; смотрите сообщения выше")
		case <-ticker.C:
		}
	}
	fmt.Printf("\nИгра готова: %s\n", webURL)
	if err := openBrowser(webURL); err != nil {
		fmt.Println("Не удалось автоматически открыть браузер:", err)
		fmt.Println("Откройте вручную:", webURL)
	}
	fmt.Println("\nОставьте это окно открытым, пока играете.")
	fmt.Println("Для остановки игры нажмите Enter в этом окне.")
	done := make(chan struct{})
	go func() { _, _ = input.ReadString('\n'); close(done) }()
	select {
	case <-done:
		fmt.Println("Работа завершена по команде пользователя.")
	case <-signals:
		fmt.Println("Получен сигнал остановки.")
	case failed := <-exited:
		fmt.Println("Процесс игры завершился:", failed)
	}
	return nil
}

func openBrowser(url string) error {
	// Constant localhost URL; it is not read from remote content or user input.
	cmd := exec.Command("rundll32.exe", "url.dll,FileProtocolHandler", url)
	return cmd.Start()
}

func stopProcessTree(c *exec.Cmd) {
	if c == nil || c.Process == nil {
		return
	}
	// Kill the entire subtree: Vite and Node.js may spawn helpers.
	killer := exec.Command("taskkill.exe", "/F", "/T", "/PID", fmt.Sprint(c.Process.Pid))
	killer.Stdout = io.Discard
	killer.Stderr = io.Discard
	if err := killer.Run(); err != nil {
		_ = c.Process.Kill()
	}
}

func tcpPortBusy(addr string) bool {
	c, err := netDial(addr)
	if err != nil {
		return false
	}
	c.Close()
	return true
}

func netDial(addr string) (io.Closer, error) {
	return (&net.Dialer{Timeout: 250 * time.Millisecond}).Dial("tcp", addr)
}

func gameRunningAlready() bool {
	client := http.Client{Timeout: 900 * time.Millisecond}
	resp, err := client.Get(serverURL)
	if err != nil {
		return false
	}
	var health struct {
		Service string `json:"service"`
		Status  string `json:"status"`
	}
	_ = json.NewDecoder(io.LimitReader(resp.Body, 4096)).Decode(&health)
	resp.Body.Close()
	if resp.StatusCode != 200 || health.Service != "synopsis-server" || health.Status != "ok" {
		return false
	}
	page, err := client.Get(webURL)
	if err != nil {
		return false
	}
	b, _ := io.ReadAll(io.LimitReader(page.Body, 12<<10))
	page.Body.Close()
	return page.StatusCode == 200 && (bytes.Contains(b, []byte("26063")) || bytes.Contains(b, []byte("id=\"root\"")))
}

func supportedNodeVersion(v string) bool {
	m := regexp.MustCompile(`^v(\d+)\.(\d+)\.(\d+)$`).FindStringSubmatch(v)
	if m == nil {
		return false
	}
	major, minor, patch := 0, 0, 0
	_, _ = fmt.Sscanf(m[1], "%d", &major)
	_, _ = fmt.Sscanf(m[2], "%d", &minor)
	_, _ = fmt.Sscanf(m[3], "%d", &patch)
	if major > 20 {
		return true
	}
	return major == 20 && (minor > 19 || minor == 19 && patch >= 0)
}

func validProjectRoot(root string) bool {
	required := []string{
		"package.json",
		filepath.Join("scripts", "dev.mjs"),
		filepath.Join("apps", "web", "package.json"),
		filepath.Join("apps", "server", "package.json"),
		filepath.Join("content", "packs", "kn01_level1.json"),
	}
	for _, name := range required {
		if info, err := os.Stat(filepath.Join(root, name)); err != nil || info.IsDir() {
			return false
		}
	}
	return true
}

func dependenciesPresent(root string) bool {
	names := []string{
		filepath.Join("apps", "server", "node_modules", "typescript", "bin", "tsc"),
		filepath.Join("apps", "web", "node_modules", "vite", "bin", "vite.js"),
		filepath.Join("apps", "server", "node_modules", "@synopsis", "content-engine"),
	}
	for _, name := range names {
		if _, err := os.Stat(filepath.Join(root, name)); err != nil {
			return false
		}
	}
	return true
}

func locateProject(exeDir string) (string, error) {
	home, _ := os.UserHomeDir()
	cwd, _ := os.Getwd()
	candidates := []string{
		exeDir, filepath.Dir(exeDir), cwd,
		filepath.Join(exeDir, "synopsis_game"),
		filepath.Join(exeDir, "synopsis_game-main"),
		filepath.Join(filepath.Dir(exeDir), "synopsis_game"),
		filepath.Join(home, "Downloads", "synopsis_game"),
		filepath.Join(home, "Downloads", "synopsis_game-main"),
		filepath.Join(home, "Desktop", "synopsis_game"),
		filepath.Join(home, "Desktop", "synopsis_game-main"),
		filepath.Join(home, "Documents", "synopsis_game"),
	}
	for _, candidate := range candidates {
		if validProjectRoot(candidate) {
			return filepath.Abs(candidate)
		}
	}
	fmt.Println("\nПапка игры не найдена рядом с лаунчером.")
	fmt.Println("1 — Я укажу путь к существующей папке synopsis_game")
	fmt.Println("2 — Скачать исходники проекта из GitHub рядом с лаунчером")
	fmt.Println("0 — Выход")
	for {
		choice := readLine("Ваш выбор [1/2/0]: ")
		switch choice {
		case "1":
			folder := strings.Trim(readLine("Полный путь к папке игры: "), "\" ")
			if validProjectRoot(folder) {
				return filepath.Abs(folder)
			}
			fmt.Println("В этой папке не найдены файлы package.json, apps/web и apps/server. Попробуйте ещё раз.")
		case "2":
			git, err := exec.LookPath("git.exe")
			if err != nil {
				return "", errors.New("Git не установлен. Установите Git for Windows или скачайте ZIP с https://github.com/f2re/synopsis_game и укажите распакованную папку")
			}
			target := filepath.Join(exeDir, "synopsis_game")
			if _, err := os.Stat(target); err == nil {
				return "", fmt.Errorf("папка %s уже существует. Выберите вариант 1 или переместите исходники в другую папку", target)
			}
			fmt.Println("Скачиваю репозиторий; это может потребовать заметного объёма трафика и диска.")
			clone := exec.Command(git, "clone", "--depth", "1", gameRepo, target)
			clone.Stdout = os.Stdout
			clone.Stderr = os.Stderr
			clone.Stdin = os.Stdin
			if err := clone.Run(); err != nil {
				return "", fmt.Errorf("Git не смог скачать проект: %w", err)
			}
			if !validProjectRoot(target) {
				return "", errors.New("полученная папка не содержит ожидаемую структуру игры")
			}
			return target, nil
		case "0", "":
			return "", errors.New("отменено пользователем")
		default:
			fmt.Println("Введите 1, 2 или 0.")
		}
	}
}

func readLine(prompt string) string {
	fmt.Print(prompt)
	line, _ := input.ReadString('\n')
	return strings.TrimSpace(line)
}

func yesNo(prompt string, defaultYes bool) bool {
	v := strings.ToLower(readLine(prompt))
	switch v {
	case "", "д", "да", "y", "yes":
		return defaultYes || v != ""
	case "н", "нет", "n", "no":
		return false
	default:
		return false
	}
}

func waitEnter(prompt string) { _ = readLine(prompt) }

type packageManager struct {
	execPath string
	prefix   []string
}

func detectPnpm() (packageManager, error) {
	if path, err := exec.LookPath("pnpm.cmd"); err == nil {
		return packageManager{execPath: path}, nil
	}
	if path, err := exec.LookPath("corepack.cmd"); err == nil {
		return packageManager{execPath: path, prefix: []string{"pnpm"}}, nil
	}
	if path, err := exec.LookPath("npx.cmd"); err == nil {
		fmt.Printf("pnpm не найден. Будет использован пакет pnpm@%s через npx.\n", requiredPnpm)
		return packageManager{execPath: path, prefix: []string{"--yes", "pnpm@" + requiredPnpm}}, nil
	}
	return packageManager{}, fmt.Errorf("нет pnpm/Corepack/npm; установите Node.js 22 и pnpm %s", requiredPnpm)
}

func installDependencies(root string) error {
	pm, err := detectPnpm()
	if err != nil {
		return err
	}
	for _, app := range []string{"apps/server", "apps/web"} {
		fmt.Printf("\nУстанавливаю пакеты %s...\n", app)
		args := append(append([]string{}, pm.prefix...), "-C", app, "install", "--ignore-workspace", "--frozen-lockfile")
		var cmd *exec.Cmd
		// .cmd/.bat wrappers are interpreted by cmd.exe on Windows.
		if strings.HasSuffix(strings.ToLower(pm.execPath), ".cmd") {
			command := "\"" + pm.execPath + "\" " + quoteCmdArgs(args)
			cmd = exec.Command("cmd.exe", "/D", "/S", "/C", "\""+command+"\"")
		} else {
			cmd = exec.Command(pm.execPath, args...)
		}
		cmd.Dir = root
		cmd.Stdin = os.Stdin
		cmd.Stdout = os.Stdout
		cmd.Stderr = os.Stderr
		if err := cmd.Run(); err != nil {
			return fmt.Errorf("ошибка установки зависимостей в %s: %w", app, err)
		}
	}
	if !dependenciesPresent(root) {
		return errors.New("установка завершилась, но TypeScript/Vite или content-engine не найдены")
	}
	return nil
}

// Executed only with our own constant arguments; path is quoted for spaces.
func quoteCmdArgs(args []string) string {
	quoted := make([]string, 0, len(args))
	for _, v := range args {
		if strings.ContainsAny(v, " \t\"") {
			quoted = append(quoted, "\""+strings.ReplaceAll(v, "\"", "")+"\"")
		} else {
			quoted = append(quoted, v)
		}
	}
	return strings.Join(quoted, " ")
}
