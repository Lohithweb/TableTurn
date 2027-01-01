"""Local QA only. Writes three HSR test orders. No schema or routing changes."""
import os
import time
from playwright.sync_api import sync_playwright

URL = "http://127.0.0.1:3010"


def check(condition, message):
    if not condition:
        raise RuntimeError(message)


def run(pw):
    browser = pw.chromium.launch(executable_path=os.getenv("CHROME_PATH") or None)
    a_context = browser.new_context()
    b_context = browser.new_context()
    api = pw.request.new_context(base_url=URL)
    boards = {}
    events = {"A": [], "B": []}
    navigations = []

    def watch(ws, station):
        ws.on("framereceived", lambda frame: events[station].append(str(frame)))

    for station, ctx in [("A", a_context), ("B", b_context)]:
        page = ctx.new_page()
        page.on("websocket", lambda ws, s=station: watch(ws, s))
        page.goto(URL + "/?station=" + station + "&kitchen=HSR")
        page.locator('[data-live="true"]').wait_for(timeout=12000)
        page.on("framenavigated", lambda frame: navigations.append(frame.url))
        boards[station] = page
    print("PASS HSR station A and B both live in separate tabs")

    def submit(dish):
        start = time.perf_counter()
        response = api.post("/api/orders", data={
            "kitchenId": "HSR", "source": "COUNTER",
            "items": [{"dishId": dish, "quantity": 1}]
        })
        check(response.status == 201, response.text())
        return response.json()["orderId"], start

    def ticket(station, identifier):
        return boards[station].locator('[data-ticket="' + identifier + '"]')

    for station, other, dish in [("A", "B", "dish-001"), ("B", "A", "dish-002")]:
        identifier, start = submit(dish)
        ticket(station, identifier).wait_for(state="visible", timeout=5000)
        elapsed = (time.perf_counter() - start) * 1000
        print(f"{station} {identifier} POST start to visible ticket {elapsed:.1f} ms")
        check(elapsed <= 2000, "Exceeded two seconds")
        boards[station].wait_for_timeout(2100)
        check(any("new-ticket" in f and identifier in f for f in events[station]),
              "Missing Socket.io new-ticket event")
        check(not ticket(other, identifier).count() and
              not any(identifier in f for f in events[other]), "Wrong station received ticket")
        check(not navigations, "Unexpected navigation during live test")
        print(f"PASS {station} within two seconds, no refresh, isolated from {other}")
        boards[station].screenshot(path="station-" + station + ".png", full_page=True)

    print("PASS all three live station criteria. Starting separate offline diagnostic.")
    a_context.set_offline(True)
    boards["A"].locator('[data-live="false"]').wait_for(timeout=8000)
    identifier, _ = submit("dish-001")
    print("Offline order", identifier)
    receipt = api.get("/api/orders/" + identifier)
    check(receipt.ok, "Order could not be retrieved through API")
    order = receipt.json()
    check(order["status"] == "CREATED" and order["kitchenId"] == "HSR"
          and any(i["dishId"] == "dish-001" for i in order["items"]),
          "Verify order status, kitchen and dish")
    check(not ticket("A", identifier).count(), "Station did not go offline")
    a_context.set_offline(False)
    boards["A"].locator('[data-live="true"]').wait_for(timeout=12000)
    check(any("station-snapshot" in f and identifier in f for f in events["A"]),
          "Missing from reconnect snapshot. Check backend/src/stations.ts")
    ticket("A", identifier).wait_for(state="visible", timeout=5000)
    boards["A"].wait_for_timeout(1000)
    check(ticket("A", identifier).count() == 1 and not ticket("B", identifier).count(),
          "Check StationBoard.tsx for missing, duplicated or unrelated cards")
    print("PASS offline order retrieved by API and restored once on A only")
    browser.close()


if __name__ == "__main__":
    with sync_playwright() as playwright:
        run(playwright)
