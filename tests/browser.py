"""Real-time, headless Chrome QA for the packaged Riftwake game.

Example: python tests/browser.py --device phone --mode story --out output/qa
Requires Python Playwright and either installed Chrome or --chrome PATH.
"""

import argparse
import json
import math
import re
from pathlib import Path
from time import monotonic, sleep
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright


ROOT = Path(__file__).resolve().parents[1]
VIEWPORTS = {"desktop": (1280, 800), "phone": (390, 844)}
MAX_SECONDS = 370
MAX_RETRIES = 2


def arguments():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--url", default=(ROOT / "dist" / "Riftwake.html").as_uri())
    parser.add_argument("--chrome", type=Path, help="Chrome executable (default: installed Chrome channel)")
    parser.add_argument("--device", choices=VIEWPORTS, default="desktop")
    parser.add_argument("--out", type=Path, default=ROOT / "output" / "browser-qa")
    parser.add_argument("--mode", choices=("story", "ace", "endless", "rush"), default="story")
    return parser.parse_args()


def contact(identifier, x, y):
    return {"id": identifier, "x": x, "y": y, "radiusX": 6, "radiusY": 6, "force": 1}


class Pilot:
    def __init__(self, page, device):
        self.page = page
        self.width, self.height = VIEWPORTS[device]
        self.cdp = page.context.new_cdp_session(page) if device == "phone" else None
        self.p1 = None
        self.fired = set()

    def touch(self, kind, points):
        self.cdp.send("Input.dispatchTouchEvent", {"type": kind, "touchPoints": points})

    def begin(self):
        self.fired.clear()
        self.origin = monotonic()
        if self.cdp:
            self.p1 = contact(1, self.width * .5, self.height * .69)
            self.touch("touchStart", [self.p1])
        else:
            self.page.mouse.move(self.width * .5, self.height * .57)

    def release(self):
        if self.p1 is not None:
            self.touch("touchEnd", [])
            self.p1 = None

    def fly(self):
        t = monotonic() - self.origin
        tx = math.sin(t * 1.18) * .64
        ty = math.cos(t * 1.42) * .56
        if self.cdp:
            self.p1 = contact(1, self.width * (.5 + tx / 3.1), self.height * (.69 - ty / 5.4))
            self.touch("touchMove", [self.p1])
        else:
            self.page.mouse.move((1 + tx * .63) * self.width * .5,
                                 (1 + .342 - ty * .394) * self.height * .5)

        # Fire once per ready interval, even if the next rendered frame is slow.
        for action, key in (("roll", "Space"), ("burst", "e")):
            button = self.page.locator(f'#stage[data-view="play"] #{action}.ready')
            if not button.is_visible():
                self.fired.discard(action)
                continue
            if action in self.fired:
                continue
            if self.cdp:
                box = button.bounding_box()
                if not box:
                    continue
                p2 = contact(2, box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)
                # Keep the captured flight finger down through both button events.
                self.touch("touchStart", [self.p1, p2])
                self.touch("touchEnd", [self.p1])
            else:
                self.page.keyboard.press(key)
            self.fired.add(action)


def observe(stage):
    # Read the public HUD attributes together so a sector change cannot mix frames.
    data = stage.evaluate("el => ({...el.dataset})")
    state = {"view": data["view"]}
    if state["view"] == "play":
        for key in ("sector", "wave"):
            state[key] = int(data[key])
        if not (1 <= state["sector"] <= 5 and state["wave"] >= 0):
            raise ValueError(f"Invalid combat HUD: {state}")
    elif state["view"] in ("pause", "lost", "won"):
        state["title"] = stage.locator("#panel-title").inner_text()
        state["panel"] = stage.locator("#panel-info").inner_text()
    return state


def play(page, args, report, progress, prefix):
    stage = page.locator("#stage")
    pilot = Pilot(page, args.device)
    short_run = args.mode in ("ace", "endless", "rush")
    started = None
    shots = 0

    def wait_view(view):
        attrs = "[data-sector][data-wave]" if view == "play" else ""
        page.locator(f'#stage[data-view="{view}"]{attrs}').wait_for(timeout=30000 if view == "menu" else 10000)

    def record(event, state, picture=False):
        nonlocal shots
        elapsed = round(monotonic() - started, 2) if started is not None else 0
        entry = {"seconds": elapsed, "event": event, "retries": report["retries"], **state}
        if picture:
            shots += 1
            entry["image"] = f"{prefix}-{shots:03d}-{event}.png"
            page.screenshot(path=args.out / entry["image"])
        if state["view"] == "play":
            report["last_play"] = state
        line = json.dumps(entry, ensure_ascii=False)
        print(line, file=progress, flush=True)
        print(line, flush=True)

    page.goto(args.url, wait_until="load", timeout=45000)
    wait_view("menu")
    record("menu", observe(stage), True)
    if args.mode != "story":
        page.locator("#modes").click()
    started = monotonic()
    deadline = started + MAX_SECONDS  # Checkpoint retries share this wall-clock budget.
    page.locator("#start" if args.mode == "story" else f"#mode-{args.mode}").click()
    wait_view("play")
    if args.device == "desktop":
        page.keyboard.press("ArrowRight", delay=220)
        page.keyboard.press("ArrowLeft", delay=220)
        page.keyboard.press("Escape")
        wait_view("pause")
        record("pause", observe(stage), True)
        page.locator("#resume").click()
        wait_view("play")

    next_shot = next_log = 0
    previous = None
    try:
        pilot.begin()
        while monotonic() < deadline:
            state = observe(stage)
            view = state["view"]
            if view == "lost" and report["retries"] < MAX_RETRIES:
                pilot.release()
                record("lost", state, True)
                report["retries"] += 1
                page.locator("#retry").click()
                wait_view("play")
                pilot.begin()
                next_shot = 0
                continue
            if view != "play":
                return view

            now = monotonic()
            if state != previous or now >= next_log or now >= next_shot:
                record("combat", state, now >= next_shot)
                previous = state
                next_log = now + 5
                if now >= next_shot:
                    next_shot = now + 20
            if short_run and state["wave"] >= 2:
                pilot.release()
                page.locator("#pause").click()
                wait_view("pause")
                record("wave-2-pause", observe(stage), True)
                page.locator("#home").click()
                wait_view("menu")
                return "wave-2-home"
            pilot.fly()
            sleep(min(.065, max(0, deadline - monotonic())))
        return "timeout"
    finally:
        pilot.release()
        report["seconds"] = round(monotonic() - started, 2)
        report["final"] = observe(stage)
        record("final", report["final"])


def run(pw, args, report, progress, prefix):
    offline = urlsplit(args.url).scheme == "file"
    width, height = VIEWPORTS[args.device]
    phone = args.device == "phone"
    errors = report["errors"]

    def on_console(message):
        text = message.text
        graphics = re.search(r"webgl|shader|gl_invalid", text, re.I)
        if message.type == "error" or (graphics and re.search(r"error|fail|invalid|context lost", text, re.I)):
            errors.append(f"console: {text[:2000]}")

    def block_web(route):
        errors.append(f"Blocked offline web request: {route.request.resource_type}")
        route.abort("blockedbyclient")

    launch = {"executable_path": str(args.chrome.resolve())} if args.chrome else {"channel": "chrome"}
    browser = pw.chromium.launch(headless=True, **launch, args=[
        "--enable-unsafe-swiftshader", "--disable-gpu-shader-disk-cache", "--disable-background-networking",
    ])
    try:
        context = browser.new_context(viewport={"width": width, "height": height}, device_scale_factor=1,
                                      is_mobile=phone, has_touch=phone, offline=offline, service_workers="block")
        if offline:
            context.route(re.compile(r"^https?://", re.I), block_web)
        page = context.new_page()
        page.set_default_timeout(10000)
        page.on("pageerror", lambda error: errors.append(f"pageerror: {error}"))
        page.on("console", on_console)
        try:
            report["outcome"] = play(page, args, report, progress, prefix)
        finally:
            if not page.is_closed():
                page.screenshot(path=args.out / f"{prefix}-final.png")
    finally:
        browser.close()


def main():
    args = arguments()
    args.out.mkdir(parents=True, exist_ok=True)
    prefix = f"{args.device}-{args.mode}"
    report = {"device": args.device, "mode": args.mode, "outcome": "error", "retries": 0, "errors": []}
    try:
        with (args.out / f"{prefix}-progress.jsonl").open("w", encoding="utf-8") as progress:
            with sync_playwright() as pw:
                run(pw, args, report, progress, prefix)
    except Exception as exc:
        report["errors"].append(f"{type(exc).__name__}: {exc}")
    expected = "won" if args.mode == "story" else "wave-2-home"
    report["passed"] = report["outcome"] == expected and not report["errors"]
    result = json.dumps(report, indent=2, ensure_ascii=False)
    (args.out / f"{prefix}-result.json").write_text(result + "\n", encoding="utf-8")
    print(result, flush=True)
    return 0 if report["passed"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
