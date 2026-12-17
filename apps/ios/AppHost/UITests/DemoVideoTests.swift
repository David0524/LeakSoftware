import XCTest

/// The demo film's iPhone footage (docs/plans/demo-video.md): the real app in the simulator,
/// signed in as the demo shop's tech Jake Turner, walked through his day while the workflow
/// records the screen (.github/workflows/demo-video-iphone.yml). Finish a stop, text the next
/// customer On My Way, start the job, answer the checklist, add a pressure test and a finding
/// with a photo, write and sign the report, quote the repair and have the customer sign, invoice
/// and record the payment, then Messages and Schedule.
///
/// Runs only when DEMO_VIDEO=1. Every step is tried and logged with the time it began
/// (DEMO_LOG_DIR/steps.json), so the film can be cut to the steps; a step that can't find its
/// control saves a screenshot and the screen's element tree and the walk goes on.
final class DemoVideoTests: XCTestCase {
    private var app: XCUIApplication!
    private var steps: [[String: Any]] = []
    private let logDir = ProcessInfo.processInfo.environment["DEMO_LOG_DIR"]

    override func setUp() {
        continueAfterFailure = true
    }

    func testDemoWalkThrough() throws {
        guard ProcessInfo.processInfo.environment["DEMO_VIDEO"] == "1" else {
            throw XCTSkip("Only for the demo film's workflow")
        }
        app = XCUIApplication()
        // The shop's own time zone, so "today" is the shop's today.
        app.launchEnvironment["TZ"] = "America/Phoenix"
        // Animations five times slower: the CI simulator draws too few pictures at full speed,
        // so the film plays them back five times as fast (apps/video/demo/prepare.ts).
        app.launchEnvironment["DEMO_ANIMATION_SPEED"] = "0.2"
        addUIInterruptionMonitor(withDescription: "System prompt") { alert in
            for title in ["Allow While Using App", "Allow", "Not Now", "Don’t Allow", "Don't Allow", "OK"]
            where alert.buttons[title].exists {
                alert.buttons[title].tap()
                return true
            }
            return false
        }
        app.launch()
        signIn()
        let today = app.tabBars.buttons["Today"]
        XCTAssertTrue(today.waitForExistence(timeout: 240), "The app didn't open after signing in")
        dismissNotificationsAsk()
        // Both prompts can come up seconds after Today does: watch for them a while.
        for _ in 0..<10 {
            clearAlerts(includingSystem: true)
            sleep(1)
        }

        mark("today")
        sleep(3)
        swipeUp(app.scrollViews.firstMatch, by: 0.25)
        sleep(2)
        swipeDown(app.scrollViews.firstMatch, by: 0.25)
        sleep(1)

        // The stop in progress is done: Mark Complete, and Today moves on to the next one.
        mark("mark-complete")
        tap(beginning: "Mark Complete for", timeout: 5)
        sleep(3)

        // On My Way: the text the customer gets, with the arrival time.
        mark("on-my-way")
        if tap(beginning: "Text", containing: "On My Way", timeout: 5) {
            sleep(4)
            mark("on-my-way-sheet")
            sleep(3)
            // Not sent: the demo shop's number is a stand-in.
            tap("Cancel", timeout: 3)
            if app.state != .runningForeground { app.activate() }
            sleep(2)
        }

        // Start the job.
        mark("start")
        tap(beginning: "Start ", timeout: 5)
        sleep(3)
        mark("open-job")
        tap("Open Checklist", timeout: 10)
        sleep(3)

        // The checklist: one answer by hand, then the rest of the section at once.
        mark("checklist")
        let leaking = app.buttons.matching(identifier: "Not Leaking").firstMatch
        if leaking.waitForExistence(timeout: 5) { press(leaking) }
        sleep(1)
        markRemaining()
        sleep(2)

        // A pressure test.
        mark("section-findings")
        section("Findings")
        sleep(2)
        mark("add-test")
        if tap("Add Test", timeout: 5) {
            sleep(2)
            choose("Test", "Pressure test")
            type("Line", "Main drain")
            type("Start pressure (PSI)", "20")
            type("End pressure (PSI)", "12")
            type("Duration (min)", "15")
            keyboardDone()
            sleep(2)
            mark("test-result")
            sleep(2)
            saveSheet("Add Test")
            sleep(3)
        }

        // The finding, pinned on the pool.
        mark("add-finding")
        if tap("Add Finding", timeout: 5) {
            sleep(2)
            type("What", "Crack in the main drain line")
            keyboardDone()
            choose("Severity", "Major")
            type("Where (optional)", "Under the deep end, 4 ft from the drain")
            keyboardDone()
            sleep(1)
            pinOnDiagram(0.38, 0.6)  // the main drain (demo/seed.mjs lays out the pool)
            sleep(2)
            saveSheet("Add Finding")
            sleep(3)
        }
        // A second, smaller one at the skimmer, so the diagram shows a worked pool.
        mark("add-finding-2")
        if tap("Add Finding", timeout: 5) {
            sleep(2)
            type("What", "Hairline crack in the skimmer throat")
            keyboardDone()
            choose("Severity", "Minor")
            sleep(1)
            pinOnDiagram(0.5, 0.2)
            sleep(2)
            saveSheet("Add Finding")
            sleep(2)
        }
        mark("diagram")
        sleep(4)

        // A photo from the job.
        mark("photos")
        section("Photos")
        sleep(2)
        if tap("Add Photo", timeout: 5) {
            sleep(3)
            pickFirstPhoto()
            sleep(4)
        }

        // Wrap-Up: the report, written for the tech, then signed by the customer.
        mark("wrap-up")
        section("Wrap-Up")
        sleep(3)
        if tapWrapUp("Report") {
            sleep(2)
            mark("write-draft")
            if tap("Write Draft", timeout: 5) {
                waitForIdle("Writing…", timeout: 120)
                sleep(2)
                mark("draft")
                swipeUp(app.scrollViews.firstMatch, by: 0.4)
                sleep(3)
                swipeDown(app.scrollViews.firstMatch, by: 0.4)
                sleep(1)
            }
            tap("Done", timeout: 3)
            sleep(2)
        }
        mark("review")
        if tap("Review with Customer", timeout: 5) {
            sleep(3)
            if app.buttons["Go to Checklist"].exists {
                tap("Go to Checklist")
                sleep(2)
                markRemaining()
                section("Wrap-Up")
                sleep(1)
                tap("Review with Customer", timeout: 5)
                sleep(2)
            }
            // No signature (owner, 2026-12-17: "Almost no one uses it"): finish it as the tech.
            // Scrolled inside the content's left margin (14 pt): a swipe over the signature pad
            // draws on it (run 12), and one at the screen's edge doesn't scroll (run 13).
            let away = app.buttons["Customer Not Here"].firstMatch
            for _ in 0..<10 where !(away.exists && away.isHittable) {
                let window = app.windows.firstMatch
                window.coordinate(withNormalizedOffset: CGVector(dx: 0.035, dy: 0.85))
                    .press(
                        forDuration: 0.05, thenDragTo: window.coordinate(withNormalizedOffset: CGVector(dx: 0.035, dy: 0.35)),
                        withVelocity: .default, thenHoldForDuration: 0.3)
                usleep(700_000)
            }
            if !away.isHittable { missed("reach Customer Not Here") }
            mark("finish-report")
            if away.exists { press(away) } else { tap("Finish Report", timeout: 3) }
            // A stray stroke on the pad: drop it, and finish without a signature again.
            let discard = app.buttons["Discard Changes"].firstMatch
            if discard.waitForExistence(timeout: 2) {
                press(discard)
                sleep(1)
                if away.exists { press(away) }
            }
            waitForIdle("Finishing…", timeout: 60)
            sleep(3)
            mark("report-finished")
            sleep(3)
            // Back to the job if the screen stays.
            if app.navigationBars.buttons.firstMatch.exists, app.navigationBars["Review and Sign"].exists {
                press(app.navigationBars.buttons.firstMatch)
                sleep(2)
            }
        }

        // The repair quote, from the shop's price book.
        mark("quote")
        section("Wrap-Up")
        sleep(1)
        if tap("New Quote", timeout: 5) {
            sleep(3)
            let suggestion = app.buttons.matching(NSPredicate(format: "label CONTAINS[c] 'drain'")).firstMatch
            if suggestion.waitForExistence(timeout: 3) {
                press(suggestion)
                sleep(2)
            }
            if app.buttons["Add from the price book"].exists {
                tap("Add from the price book")
                sleep(1)
                let item = app.buttons.matching(NSPredicate(format: "label CONTAINS[c] 'drain' OR label CONTAINS[c] 'repair'")).firstMatch
                if item.waitForExistence(timeout: 3) { press(item) }
                sleep(1)
                tap("Add Item", timeout: 3)
                sleep(2)
            }
            if !app.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Remove '")).firstMatch.exists {
                type("Custom line", "Repair main drain line")
                type("Price ($)", "1450")
                keyboardDone()
                tap("Add Line", timeout: 3)
                sleep(2)
            }
            swipeUp(app.scrollViews.firstMatch, by: 0.3)
            sleep(2)
            mark("send-quote")
            tapReached("Send Quote")
            waitForIdle("Sending…", timeout: 60)
            sleep(3)
            mark("quote-sent")
            sleep(2)
            tap("Done", timeout: 3)
            sleep(2)
        }

        // The invoice, and the payment taken on site.
        mark("invoice")
        if tapWrapUp("Invoice") {
            sleep(2)
            if tap("Create Invoice", timeout: 5) { waitForIdle("Creating…", timeout: 60) }
            sleep(3)
            swipeUp(app.scrollViews.firstMatch, by: 0.4)
            sleep(2)
            mark("send-invoice")
            tapReached("Send Without Email")
            sleep(4)
            mark("payment")
            swipeUp(app.scrollViews.firstMatch, by: 0.4)
            sleep(1)
            let paidBy = app.segmentedControls["Paid by"]
            if paidBy.waitForExistence(timeout: 3) {
                for _ in 0..<6 where !paidBy.isHittable {
                    swipeUp(app.scrollViews.firstMatch, by: 0.3)
                    usleep(600_000)
                }
                press(paidBy.buttons["Check"])
            }
            sleep(1)
            if app.textFields["Check number"].exists {
                type("Check number", "4417")
                keyboardDone()
            }
            sleep(1)
            tapReached("Record Payment")
            waitForIdle("Recording…", timeout: 60)
            sleep(3)
            mark("paid")
            sleep(3)
            tap("Not Now", timeout: 3)
            sleep(2)
            tap("Done", timeout: 3)
            sleep(2)
        }
        mark("wrap-up-done")
        sleep(3)

        // Messages: the customer thread, from the company number.
        mark("messages")
        press(app.tabBars.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Messages'")).firstMatch)
        sleep(3)
        let thread = app.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Cindy Barnes'")).firstMatch
        if thread.waitForExistence(timeout: 5) { press(thread) } else { missed("thread") }
        sleep(3)
        mark("compose")
        let composer = app.textViews["Message"]
        if composer.waitForExistence(timeout: 3) {
            press(composer)
            composer.typeText("You're welcome! We'll see you Thursday for the repair.")
            sleep(3)
        }
        press(app.navigationBars.buttons.firstMatch)
        sleep(2)

        // Schedule: the day's route on the map.
        mark("schedule")
        press(app.tabBars.buttons["Schedule"])
        sleep(4)
        swipeUp(app.scrollViews.firstMatch, by: 0.3)
        sleep(3)
        mark("schedule-week")
        let view = app.segmentedControls["View"]
        if view.waitForExistence(timeout: 3) { press(view.buttons["Week"]) }
        sleep(4)
        mark("today-again")
        press(today)
        sleep(4)
        mark("end")
        writeLog()
    }

    // MARK: - Steps

    private func signIn() {
        let email = app.textFields["Email"]
        guard email.waitForExistence(timeout: 30) else { return }
        press(email)
        email.typeText("jake@demo.leakbook.test")
        let password = app.secureTextFields["Password"]
        press(password)
        password.typeText("leakbook-demo")
        press(app.buttons["Sign In"].firstMatch)
    }

    /// iOS's Save Password? sheet (shown by the system, not the app) and the app's own
    /// Turn On Notifications? question, in whichever order they come.
    private func dismissNotificationsAsk() {
        let springboard = XCUIApplication(bundleIdentifier: "com.apple.springboard")
        for _ in 0..<4 {
            var done = false
            for owner in [springboard, app!] {
                let notNow = owner.buttons["Not Now"].firstMatch
                if notNow.waitForExistence(timeout: 3) {
                    // The system sheet's button reads as hittable but refuses a normal tap:
                    // tap the screen where it is.
                    tapScreen(at: notNow.frame)
                    sleep(2)
                    done = true
                }
            }
            if !done { break }
        }
    }

    /// Closes iOS's Save Password? sheet and the app's Turn On Notifications? alert (and any
    /// other alert with a way to say no), which come up late and block every tap behind them.
    private func clearAlerts(includingSystem: Bool = false) {
        var owners: [XCUIApplication] = [app]
        if includingSystem { owners.append(XCUIApplication(bundleIdentifier: "com.apple.springboard")) }
        // iOS's Save Password? sheet shows inside the app's own tree, over the app's alert, so
        // it goes first.
        for owner in owners {
            for box in [owner.sheets["Save Password?"], owner.alerts.firstMatch] where box.exists {
                for label in ["Not Now", "Cancel", "Don’t Allow", "Don't Allow"] {
                    let button = box.buttons[label]
                    guard button.exists else { continue }
                    if button.isHittable { button.tap() } else { tapScreen(at: button.frame) }
                    sleep(1)
                    break
                }
            }
        }
    }

    /// Taps the screen at the middle of a frame (screen points), whichever app owns it.
    private func tapScreen(at frame: CGRect) {
        guard !frame.isEmpty else { return }
        touch(CGPoint(x: frame.midX, y: frame.midY))
        app.coordinate(withNormalizedOffset: .zero)
            .withOffset(CGVector(dx: frame.midX, dy: frame.midY))
            .tap()
    }

    /// Taps an element, or the point where it is when XCUITest calls it not hittable (another
    /// process's sheet or a glass layer over it), never failing the walk.
    private func press(_ element: XCUIElement) {
        clearAlerts()
        if element.exists { touch(CGPoint(x: element.frame.midX, y: element.frame.midY)) }
        if element.isHittable {
            element.tap()
        } else if element.exists {
            element.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap()
        }
    }

    private func markRemaining() {
        for _ in 0..<8 {
            let all = app.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Mark ' AND label ENDSWITH 'Not Leaking'"))
            let button = all.firstMatch
            guard button.waitForExistence(timeout: 2) else { break }
            // Only a reachable button: one under the tab bar took the tap to Schedule (run 9).
            for _ in 0..<4 where !button.isHittable {
                swipeUp(app.scrollViews.firstMatch, by: 0.3)
                usleep(600_000)
            }
            guard button.isHittable else { break }
            touch(CGPoint(x: button.frame.midX, y: button.frame.midY))
            button.tap()
            sleep(1)
        }
    }

    private func section(_ name: String) {
        let segmented = app.segmentedControls["Job sections"]
        if segmented.waitForExistence(timeout: 3), segmented.buttons[name].exists {
            press(segmented.buttons[name])
            return
        }
        let button = app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", name)).firstMatch
        if button.waitForExistence(timeout: 3) { press(button) } else { missed("section \(name)") }
    }

    private func tapWrapUp(_ word: String) -> Bool {
        let row = app.buttons.matching(NSPredicate(format: "label CONTAINS %@ AND label BEGINSWITH 'Step'", word)).firstMatch
        if row.waitForExistence(timeout: 5) {
            press(row)
            return true
        }
        missed("wrap-up \(word)")
        return false
    }

    private func choose(_ field: String, _ option: String) {
        let menu = app.buttons[field].firstMatch
        guard menu.waitForExistence(timeout: 3) else { return missed("menu \(field)") }
        press(menu)
        sleep(1)
        let item = app.buttons[option].firstMatch
        if item.waitForExistence(timeout: 3) { press(item) } else { missed("option \(option)") }
        sleep(1)
    }

    private func type(_ field: String, _ text: String) {
        let input = app.textFields[field].exists ? app.textFields[field] : app.textViews[field]
        guard input.waitForExistence(timeout: 3) else { return missed("field \(field)") }
        // A tap while the sheet still moves can miss focus: tap again until the keyboard is up.
        for attempt in 0..<2 {
            if attempt == 0 { press(input) } else { tapScreen(at: input.frame) }
            if app.keyboards.firstMatch.waitForExistence(timeout: 2), hasFocus(input) { break }
        }
        // In a sheet whose field already has the keyboard, taps on the next field don't take
        // focus (run 6): step there with the keyboard toolbar's Next, as a person would.
        let next = app.toolbars.buttons["Next"]
        for _ in 0..<6 where !hasFocus(input) && next.exists && next.isEnabled {
            press(next)
            usleep(600_000)
        }
        guard hasFocus(input) else { return missed("focus \(field)") }
        input.typeText(text)
        usleep(400_000)
    }

    private func hasFocus(_ element: XCUIElement) -> Bool {
        (element.value(forKey: "hasKeyboardFocus") as? Bool) ?? false
    }

    private func keyboardDone() {
        let done = app.toolbars.buttons["Done"]
        if done.exists { press(done) } else if app.keyboards.buttons["Done"].exists { press(app.keyboards.buttons["Done"]) }
        usleep(500_000)
    }

    /// Scrolls until a button of this name can take a tap, then taps it. The job screen's own
    /// Send Quote sits under the sheet and never can (run 10 tapped below the sheet's, which was
    /// off screen, and Record Payment was never reached).
    @discardableResult
    private func tapReached(_ title: String, timeout: TimeInterval = 5) -> Bool {
        let query = app.buttons.matching(identifier: title)
        guard query.firstMatch.waitForExistence(timeout: timeout) else {
            missed(title)
            return false
        }
        for _ in 0..<8 {
            if let button = query.allElementsBoundByIndex.first(where: { $0.exists && $0.isHittable }) {
                press(button)
                return true
            }
            swipeUp(app.scrollViews.firstMatch, by: 0.35)
            usleep(700_000)
        }
        missed("reach \(title)")
        return false
    }

    /// The sheet's own save button: the bottom bar's, which has the sheet's title.
    private func saveSheet(_ title: String) {
        // The lowest on screen: the job screen's own button of that name sits behind the sheet
        // (run 7 tapped it, and the sheet never saved).
        let buttons = app.buttons.matching(identifier: title).allElementsBoundByIndex
        guard let save = buttons.filter(\.exists).max(by: { $0.frame.maxY < $1.frame.maxY }) else {
            return missed("save \(title)")
        }
        press(save)
    }

    /// Drops the pin at (x, y), fractions of the diagram. The pin picker is a button ("Pool
    /// diagram. Tap where the leak is."), not an other element (run 8 fell back to a guess).
    private func pinOnDiagram(_ x: Double, _ y: Double) {
        let pin = app.staticTexts["Tap where the leak is."]
        if pin.exists { swipeUp(app.scrollViews.firstMatch, by: 0.3) }
        let diagram = app.descendants(matching: .any)
            .matching(NSPredicate(format: "label BEGINSWITH 'Pool diagram. Tap'")).firstMatch
        if diagram.waitForExistence(timeout: 2) {
            if !diagram.isHittable { swipeUp(app.scrollViews.firstMatch, by: 0.25) }
            let f = diagram.frame
            touch(CGPoint(x: f.minX + f.width * x, y: f.minY + f.height * y))
            diagram.coordinate(withNormalizedOffset: CGVector(dx: x, dy: y)).tap()
        } else if pin.exists {
            pin.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0)).withOffset(CGVector(dx: 0, dy: 120)).tap()
        }
    }

    private func pickFirstPhoto() {
        let image = app.images.firstMatch
        if image.waitForExistence(timeout: 6) {
            press(image)
        } else {
            let any = app.scrollViews.otherElements.images.firstMatch
            if any.exists { press(any) } else { missed("photo picker") }
        }
        sleep(2)
        for title in ["Add", "Done", "Choose"] where app.buttons[title].exists {
            press(app.buttons[title])
            break
        }
    }

    /// A signature in a few strokes across the box.
    // MARK: - Helpers

    @discardableResult
    private func tap(_ label: String, timeout: TimeInterval = 2) -> Bool {
        let button = app.buttons[label].firstMatch
        if button.waitForExistence(timeout: timeout) {
            press(button)
            return true
        }
        missed(label)
        return false
    }

    @discardableResult
    private func tap(beginning prefix: String, containing: String? = nil, timeout: TimeInterval = 2) -> Bool {
        let predicate = containing.map { NSPredicate(format: "label BEGINSWITH %@ AND label CONTAINS %@", prefix, $0) }
            ?? NSPredicate(format: "label BEGINSWITH %@", prefix)
        let button = app.buttons.matching(predicate).firstMatch
        if button.waitForExistence(timeout: timeout) {
            press(button)
            return true
        }
        missed(prefix)
        return false
    }

    private func waitForIdle(_ busy: String, timeout: TimeInterval) {
        let deadline = Date().addingTimeInterval(timeout)
        sleep(1)
        while Date() < deadline, app.buttons[busy].exists || app.staticTexts[busy].exists {
            sleep(1)
        }
    }

    private func swipeUp(_ element: XCUIElement, by fraction: CGFloat) {
        let target = element.exists ? element : app.windows.firstMatch
        let start = target.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.7))
        let end = target.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.7 - fraction))
        start.press(forDuration: 0.05, thenDragTo: end, withVelocity: .slow, thenHoldForDuration: 0.2)
    }

    private func swipeDown(_ element: XCUIElement, by fraction: CGFloat) {
        let target = element.exists ? element : app.windows.firstMatch
        let start = target.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.3))
        let end = target.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.3 + fraction))
        start.press(forDuration: 0.05, thenDragTo: end, withVelocity: .slow, thenHoldForDuration: 0.2)
    }

    /// Where a tap is about to land, in points, for the film's touch ripples (DEMO-TAP lines).
    private func touch(_ point: CGPoint) {
        print("DEMO-TAP \(Date().timeIntervalSince1970) \(Int(point.x)) \(Int(point.y))")
    }

    private func mark(_ name: String) {
        clearAlerts(includingSystem: true)
        steps.append(["name": name, "t": Date().timeIntervalSince1970])
        print("DEMO-STEP \(Date().timeIntervalSince1970) \(name)")
        let shot = XCTAttachment(screenshot: app.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
        writeLog()
    }

    private func missed(_ what: String) {
        steps.append(["name": "missed: \(what)", "t": Date().timeIntervalSince1970])
        print("DEMO-STEP \(Date().timeIntervalSince1970) missed: \(what)")
        print("DEMO-TREE-BEGIN \(what)\n\(app.debugDescription)\nDEMO-TREE-END")
        let tree = XCTAttachment(string: app.debugDescription)
        tree.name = "tree – \(what)"
        tree.lifetime = .keepAlways
        add(tree)
        let shot = XCTAttachment(screenshot: app.screenshot())
        shot.name = "missed – \(what)"
        shot.lifetime = .keepAlways
        add(shot)
        if let logDir {
            try? app.debugDescription.write(
                toFile: "\(logDir)/tree-\(steps.count)-\(what.replacingOccurrences(of: "/", with: "-")).txt",
                atomically: true, encoding: .utf8)
        }
    }

    private func writeLog() {
        guard let logDir,
            let data = try? JSONSerialization.data(withJSONObject: steps, options: [.prettyPrinted])
        else { return }
        try? data.write(to: URL(fileURLWithPath: "\(logDir)/steps.json"))
    }
}
