#if os(iOS)
    import Supabase
    import SundeckCore
    import SundeckSync
    import SundeckTokens
    import SwiftUI
    import UIKit

    extension EnvironmentValues {
        /// On only in the screenshot test of Reorder.
        @Entry var todayStartsReordering = false
    }

    /// Today (spec 5.1): the signed-in tech's stops for today in route order, with the driving
    /// between them, directions, a call button and On My Way. Computed on the phone from synced
    /// jobs; drive times are the shop's cached live times when online, else estimates. Port of
    /// apps/web/src/app/(office)/today/page.tsx.
    struct TodayScreen: View {
        @Environment(Session.self) private var session
        @Environment(SyncService.self) private var sync
        @Environment(AppEnvironment.self) private var app
        @Environment(\.openRoute) private var openRoute
        @Environment(\.openTab) private var openTab
        @Environment(\.openURL) private var openURL
        @State private var techId: String?
        @State private var day: TodayDay?
        @State private var weather: Weather?
        @State private var drive = DriveTimes()
        /// The stop the tech swiped or tapped to on the card (nil: the one the day is on). Back to
        /// now when the app opens again, the day changes, or a stop is started or completed.
        @State private var viewing: String?
        /// The stop just completed: drawn done with its check for a moment, then the card slides
        /// on (owner, 2026-10-20: no minute's hold; gestures spec section 9).
        @State private var flash: String?
        /// "Derek Jeter done", with Undo (the stop's Reopen Visit or Mark Not Complete).
        @State private var banner: ResultBanner?
        @State private var undoJob: String?
        /// Whether the "N done" row is open.
        @State private var showDone = false
        /// Reorder: the list in edit mode, as iOS Reminders (owner, 2026-10-20).
        @State private var reordering = false
        /// Screenshot tests open Reorder straight away.
        @Environment(\.todayStartsReordering) private var startsReordering
        /// Do Later just done: "Moved." and Undo where the button was, for 5 seconds.
        @State private var moved: StopMoveUndo?
        /// The last move's message, or why it wasn't made.
        @State private var moveNote: (text: String, error: Bool)?
        /// Reorder's stops still to do, in the order just chosen: the rows move there at once,
        /// with a spring, before the day is read again (owner, 2026-10-21: "make reordering jobs
        /// just as smooth" as Reorder Techs).
        @State private var pendingOrder: [String]?
        /// The white card's top in the page, where the water-blue band ends 44 pt lower.
        @State private var cardTop: CGFloat = 0
        /// The page is at its top: the bar is clear over the band (white status bar and buttons).
        @State private var atTop = true
        /// The page's scroll, for the band only (TodayBand.swift).
        @State private var bandScroll = TodayBandScroll()
        @Environment(\.scenePhase) private var scenePhase
        @Environment(\.accessibilityReduceMotion) private var reduceMotion

        var body: some View {
            Group {
                if showsReorderList, let day, let route = day.route {
                    reorderList(day, route)
                } else {
                    page
                }
            }
            .refreshable { await sync.syncNow() }
            .undoWindow($moved)
            .onChange(of: techId) { _, _ in
                reordering = false
                moved = nil
                moveNote = nil
            }
            .onChange(of: reordering) { _, _ in
                moveNote = nil
                // The page comes back at its top.
                atTop = true
                bandScroll.offset = 0
            }
            .onAppear { if startsReordering { reordering = true } }
            .onChange(of: app.stopRequest, initial: true) { _, request in
                // A Live Activity button: show my day, where the stop's card does it (a done stop's
                // card is in the "N done" row, which opens).
                if request != nil {
                    techId = nil
                    reordering = false
                }
                if let request, let day,
                    day.route?.jobs.first(where: { $0.id == request.jobId })?.doneOn(day.ctx.today) == true
                {
                    showDone = true
                }
            }
            // The title is always "Today" (Whose Day's pill names whose day it is), drawn in the
            // page so the pill can sit on its row; Reorder's list keeps the bar's large title.
            .rootTitle("Today", inPage: !showsReorderList)
            .toolbar {
                reorderToolbar
                NewJobToolbar(back: "Today")
            }
            .environment(\.barOnBand, barOnBand)
            .task(id: "\(sync.revision)|\(session.company?.id ?? "")|\(techId ?? "")|\(drive.known.count)") {
                await reload()
            }
            .task(id: "\(day?.showTeam == true)|\(scenePhase == .active)") {
                // The owner's Team live (owner, 2026-10-22): teammates' changes come down every 15
                // seconds while it shows (the app otherwise syncs every minute).
                guard day?.showTeam == true, scenePhase == .active else { return }
                while !Task.isCancelled {
                    try? await Task.sleep(for: .seconds(teamSyncSeconds))
                    if Task.isCancelled { return }
                    await sync.syncNow()
                }
            }
            .task(id: flash) {
                guard flash != nil else { return }
                try? await Task.sleep(for: .seconds(0.6))
                flash = nil
            }
            .resultBanner($banner, onUndo: { undoCompleted() })
            .onChange(of: scenePhase) { _, phase in
                // Back to the stop the day is on when the app opens again.
                if phase == .active { viewing = nil }
            }
            .task(id: session.company?.id) {
                guard let company = session.company, let user = session.user else { return }
                // Read off the main thread: every job's row, for the drive times' points.
                let store = sync.store
                let (zip, keys) = await Task.detached(priority: .utility) {
                    let ctx = scheduleContext(store, company: company, userId: user.id)
                    return (
                        ctx.shopZip, routePoints(scheduleJobs(store, companyId: company.id), starts: ctx.startPoints)
                    )
                }.value
                async let w = app.api.weather(zip: zip)
                drive = await cachedDriveTimes(app, companyId: company.id, keys: keys)
                weather = await w
            }
        }

        /// Reorder's list is up (there are stops to reorder).
        private var showsReorderList: Bool { reordering && day?.route?.jobs.isEmpty == false }

        /// The water-blue band shows: there's a card (stops today) and it isn't put away for
        /// Reorder (docs/design/2026-12-13-today-header.md: no band otherwise).
        private var hasBand: Bool {
            // While the day loads, its skeleton is laid out on the band too (owner, 2026-12-14:
            // the skeletons should match the page).
            if !reordering && loadingDay { return true }
            guard !reordering, session.company != nil, let day, let route = day.route, !route.jobs.isEmpty else {
                return false
            }
            return day.hero() != nil
        }

        /// The first read, or the first sync still bringing the day down: Today shows the shapes of
        /// the day, not "Nothing on your route today" (loading.md).
        private var loadingDay: Bool {
            session.company != nil && (day == nil || (sync.firstSyncRunning && day?.route == nil))
        }

        /// The bar is over the band: the page has a band and sits at its top.
        private var barOnBand: Bool { hasBand && atTop }

        /// Today as it usually is: the title with the weather, the date with Whose Day, the card
        /// (its top on the band) and the stops.
        private var page: some View {
            let band = hasBand
            let bottom = bandBottom
            return ScrollView {
                // Rows are built as they scroll on (gestures spec section 6: long lists virtualized).
                LazyVStack(alignment: .leading, spacing: 0) {
                    titleRow(band: band)
                    if loadingDay {
                        TodaySkeleton(band: band) { cardTop = $0 }
                    } else if let company = session.company, let day {
                        // 16 pt from the date to the card's top line on the band (owner,
                        // 2026-12-13: "clean up some of the text spacing at the top"). Whose Day's
                        // pill adds no height to the date's row, so the gap is the same with it.
                        dateLine(day, band: band).padding(.bottom, band ? 16 : 24)
                        if !band { notices(company, day, gap: 24) }
                        route(day, company: company, band: band)
                    }
                }
                .padding(.horizontal, CGFloat(Spacing.pageMargin))
                .padding(.bottom, 24)
                .coordinateSpace(.named(TodayBand.space))
            }
            .background { if band { TodayBand(bottom: bottom, scroll: bandScroll) } }
            .background(Color.bg)
            .rootTitleScroll()
            .onScrollGeometryChange(for: CGFloat.self) {
                TodayBand.offset($0, bottom: bottom)
            } action: { _, now in
                bandScroll.offset = now
            }
            // At the top within half a point, away from it past 12 points, and as it was in
            // between, so a small bounce at the top doesn't flip the bar back and forth (each flip
            // redraws the page and its bar).
            .onScrollGeometryChange(for: TopZone.self) {
                TopZone(offset: $0.contentOffset.y + $0.contentInsets.top)
            } action: { _, zone in
                switch zone {
                case .top: if !atTop { atTop = true }
                case .away: if atTop { atTop = false }
                case .between: break
                }
            }
        }

        /// The band's bottom in the page: 44 pt into the white card.
        private var bandBottom: CGFloat { cardTop + TodayBand.overlap }

        /// Where the page is against its top, for `atTop`.
        private enum TopZone: Equatable {
            case top, between, away

            init(offset: CGFloat) {
                self = offset <= 0.5 ? .top : offset > 12 ? .away : .between
            }
        }

        /// "Today" (34 pt Barlow Semi Condensed ExtraBold; white on the band) and, at the row's
        /// trailing edge and centered on the title, the weather (owner, 2026-12-13: website "option
        /// 2"). No weather: the title alone. When both don't fit on one line (the largest text
        /// sizes), the weather goes under the title.
        private func titleRow(band: Bool) -> some View {
            let title = Text("Today")
                .textRole(.largeTitle)
                .foregroundStyle(band ? Color.white : Color.text)
                .lineLimit(1)
                // The bar's own title (clear while this one shows) is VoiceOver's.
                .accessibilityHidden(true)
            return Group {
                if let weather {
                    let badge = WeatherBadge(weather: weather, onBand: band)
                        .textRole(band ? TypeRole.secondary : TypeRole.body)
                    ViewThatFits(in: .horizontal) {
                        HStack(alignment: .center, spacing: 12) {
                            title
                            Spacer(minLength: 0)
                            badge
                        }
                        VStack(alignment: .leading, spacing: 4) {
                            title
                            badge
                        }
                    }
                } else {
                    title
                }
            }
            .frame(maxWidth: .infinity, minHeight: minTarget, alignment: .leading)
        }

        /// Whether Whose Day shows: owners and admins with more than one tech.
        private func showsWhoseDay(_ day: TodayDay) -> Bool { day.ctx.isManager && day.techs.count > 1 }

        /// The date (15 pt white at 92% on the band; on the gray page as before) and, at the row's
        /// trailing edge, Whose Day, so the date and the pill sit level (owner, 2026-12-13). Techs
        /// see the date alone. The row is the date's height, pill or not, so the date sits right
        /// under the title on every screen: the pill's 36 pt capsule and 44 pt tap area reach
        /// past the row above and below (owner, 2026-12-13: the spacing at the top "is a bit
        /// messy").
        private func dateLine(_ day: TodayDay, band: Bool) -> some View {
            HStack(alignment: .center, spacing: 12) {
                Text(formatDay(day.ctx.today, long: true))
                    .foregroundStyle(band ? TodayHeroCard.soft : Color.textMuted)
                    .textRole(band ? TypeRole.secondary : TypeRole.body)
                    .fixedSize(horizontal: false, vertical: true)
                    .frame(maxWidth: .infinity, alignment: .leading)
                // No sideways swipe between teammates' days (owner, 2026-10-21): the pill is the
                // way to switch. The Team list is on the desktop website only (owner, 2026-10-22:
                // "definitely not on mobile"); day.showTeam still keeps the owner's Today syncing.
                if showsWhoseDay(day) {
                    WhoseDayMenu(day: day, onBand: band) { pickTech($0) }
                        // Laid out 20 pt tall (the date's line), drawn and tapped at full size.
                        .padding(.vertical, -WhoseDayMenu.overhang)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            // No "Next Stop in Maps" here: the card's Directions does it (owner, 2026-10-20).
        }

        /// The sync bar and Getting Started: under the date on the gray page, under the card when
        /// the band shows. `gap` is the space after each.
        @ViewBuilder private func notices(_ company: CompanyContext, _ day: TodayDay, gap: CGFloat) -> some View {
            // In the page, as on the other tabs: pinned under the bar (a top safe-area inset) it
            // kept iOS from drawing the large title (2026-10-21).
            SyncBarSlot(edges: .bottom, length: gap)
            // Getting Started is off on the phone for now: inside the tab view it stops Today
            // drawing in the simulator screenshots, cause not found yet (docs/plans/swift-app.md).
            if day.ctx.isManager && GettingStartedCard.enabled {
                GettingStartedCard(company: company).padding(.bottom, gap)
            }
        }

        /// Whose day: a teammate's, and the card back to their now.
        private func pickTech(_ id: String) {
            viewing = nil
            techId = id
        }

        /// Undo on the "done" banner: the stop's Reopen Visit or Mark Not Complete.
        private func undoCompleted() {
            guard let id = undoJob, let company = session.company, let day else { return }
            undoJob = nil
            _ = try? StopWrites.mark(
                sync, companyId: company.id, settings: company.settings, jobId: id, complete: false,
                day: day.ctx.today, visitReports: app.visitReports)
        }

        /// The card for the stop you're on (owner, 2026-10-20), its top on the band, then the
        /// stops, each its own card 12 apart (owner, 2026-12-13): the done ones folded into one "N
        /// done" card, the card's stop marked Now, and the drive home as a muted line under the
        /// last card.
        @ViewBuilder private func route(_ day: TodayDay, company: CompanyContext, band: Bool) -> some View {
            if let route = day.route, !route.jobs.isEmpty {
                let stops = Array(route.jobs.enumerated())
                let done = stops.filter { $0.element.doneOn(day.ctx.today) }
                let left = stops.filter { !$0.element.doneOn(day.ctx.today) }
                let now = day.next?.id
                let chips = day.driveChips
                let chip = { (i: Int) in chips.indices.contains(i) ? chips[i] : nil }
                LazyVStack(alignment: .leading, spacing: 12) {
                    TodayHeroPager(
                        day: day, viewing: $viewing, flash: flash, moves: stopMoves, onCardTop: { cardTop = $0 }
                    )
                    .padding(.bottom, 4)
                    if moveNote != nil { moveNoteLine }
                    if band { notices(company, day, gap: 0) }
                    if !done.isEmpty {
                        TodayDoneRow(count: done.count, open: $showDone).card(padding: 0)
                        if showDone {
                            ForEach(done, id: \.element.id) { i, job in
                                TodayStopCard(
                                    number: i + 1, job: job, day: day, leg: route.summary.legs[routeIndex: i] ?? 0,
                                    drive: chip(i), isNext: false, moves: stopMoves,
                                    undoShown: moved?.jobId == job.id ? moved : nil
                                )
                                .equatable()
                            }
                        }
                    }
                    ForEach(left, id: \.element.id) { i, job in
                        TodayStopCard(
                            number: i + 1, job: job, day: day, leg: route.summary.legs[routeIndex: i] ?? 0,
                            drive: chip(i), isNext: job.id == now, moves: stopMoves,
                            undoShown: moved?.jobId == job.id ? moved : nil
                        )
                        .equatable()
                    }
                    if let home = day.driveHomeText {
                        TodayDriveHome(text: home)
                    }
                }
            } else if let next = day.nextDay {
                // The next day with stops (owner, 2026-10-29: "An empty Today shows what's next").
                VStack(alignment: .leading, spacing: 12) {
                    Text("Nothing on \(day.techId == day.ctx.userId ? "your" : "this") route today.")
                        .textRole(.body).foregroundStyle(Color.textMuted)
                    VStack(alignment: .leading, spacing: 4) {
                        Text(next.heading).textRole(.cardTitle).foregroundStyle(Color.text)
                            .accessibilityAddTraits(.isHeader)
                        Text(next.line).textRole(.body).foregroundStyle(Color.text)
                        Text(next.names).textRole(.body).foregroundStyle(Color.textMuted)
                        HStack {
                            Spacer()
                            Button(next.button) {
                                ScheduleRequest.open(next.date)
                                openTab(.schedule)
                            }
                            .buttonStyle(.secondary)
                        }
                        .padding(.top, 8)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .card()
                }
            } else {
                EmptyState(
                    text: "Nothing on \(day.techId == day.ctx.userId ? "your" : "this") route today.",
                    link: "Open the schedule."
                ) { openTab(.schedule) }
            }
        }

        /// No summary line over the day (owner, 2026-10-22: "Get rid of this on all platforms: 0 of
        /// 4 stops done. 4 stops · 1 hr 37 min driving"); the card says "Stop 1 of 4". Reorder is in
        /// the navigation bar (`reorderToolbar`); only the last move's message shows at the top.
        @ViewBuilder private var moveNoteLine: some View {
            if let moveNote {
                Text(moveNote.text)
                    .textRole(.secondary)
                    .foregroundStyle(moveNote.error ? Color.fail : Color.textMuted)
                    .fixedSize(horizontal: false, vertical: true)
                    .frame(maxWidth: .infinity, alignment: .leading)
            }
        }

        /// Reorder (Done while reordering) in the navigation bar beside New Job, as iOS lists put
        /// Edit (owner, 2026-10-22: "The reorder button takes up a full horizontal line. Move it
        /// elsewhere").
        @ToolbarContentBuilder private var reorderToolbar: some ToolbarContent {
            if reordering || day?.reorderable == true {
                ToolbarItem(placement: .topBarTrailing) {
                    Button(reordering ? TodayReorderText.done : TodayReorderText.reorder) {
                        withAnimation(Motion.smooth) { reordering.toggle() }
                    }
                    .fontWeight(reordering ? .semibold : .regular)
                    // White over the band.
                    .tint(barOnBand ? Color.white : Color.link)
                    .accessibilityHint(reordering ? "Ends reordering" : "Drag stops to change their order")
                }
            }
        }

        /// Reorder (owner, 2026-10-20): the day's stops still to do in a list in edit mode, as iOS
        /// Reminders. Each stop that can move has a drag handle (Move Up and Move Down are VoiceOver
        /// actions; owner, 2026-10-22: the buttons "take up so much space and are redundant to the
        /// drag"); one that can't shows a lock and why. Each move saves at
        /// once, and the times and drives update as you go. Done ends it.
        private func reorderList(_ day: TodayDay, _ route: DayRoute) -> some View {
            let shown = shownJobs(day, route)
            let stops = Array(shown.enumerated()).filter { !$0.element.doneOn(day.ctx.today) }
            // Move Up and Move Down follow the order shown, before the save comes back.
            let can = { (job: ScheduleJob, place: StopPlace) in
                canReorderDay(day.ctx, techId: day.techId)
                    && reorderIndex(
                        shown, jobId: job.id, to: place, routeTech: day.techId, today: day.ctx.today,
                        timeZone: day.ctx.timeZone) != nil
            }
            return List {
                if moveNote != nil {
                    Section { moveNoteLine.plainListRow() }
                }
                Section {
                    ForEach(stops, id: \.element.id) { i, job in
                        let lock = day.lock(job)
                        TodayReorderRow(
                            number: i + 1, job: job, timeZone: day.ctx.timeZone,
                            leg: route.summary.legs[routeIndex: i] ?? 0, first: i == 0, start: day.startLabel,
                            lock: lock,
                            canUp: can(job, .up), canDown: can(job, .down)
                        ) { place in
                            moveStop(job, place, from: .reorder)
                        }
                        .moveDisabled(lock != nil)
                    }
                    .onMove { from, to in
                        guard let first = from.first, to != first, to != first + 1 else { return }
                        // `to` counts the stop itself; places count the others.
                        moveStop(stops[first].element, .place(to > first ? to - 1 : to), from: .reorder)
                    }
                } footer: {
                    Text(verbatim: "\(durationLabel(route.summary.backLegMin)) \(backLegLabel(day.endLabel))")
                        .textRole(.secondary)
                        .foregroundStyle(Color.textMuted)
                }
            }
            .listStyle(.insetGrouped)
            .scrollContentBackground(.hidden)
            .background(Color.bg)
            .environment(\.editMode, .constant(.active))
            .rootTitleScroll()
        }

        /// The day's stops with Reorder's just-chosen order applied to the ones still to do (done
        /// stops keep their places).
        private func shownJobs(_ day: TodayDay, _ route: DayRoute) -> [ScheduleJob] {
            guard let pendingOrder else { return route.jobs }
            let byId = Dictionary(route.jobs.map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a })
            let todo = route.jobs.filter { !$0.doneOn(day.ctx.today) }
            guard Set(pendingOrder) == Set(todo.map(\.id)), pendingOrder.count == todo.count else { return route.jobs }
            var next = pendingOrder.makeIterator()
            return route.jobs.map { job in
                job.doneOn(day.ctx.today) ? job : (next.next().flatMap { byId[$0] } ?? job)
            }
        }

        /// Do Later and Undo for the card and the stops.
        private var stopMoves: StopMoves {
            StopMoves(
                pending: moved, doLater: { job, source in moveStop(job, .later, from: source) },
                undoMove: { undoMove($0) })
        }

        /// Moves a stop with the Schedule's move, saved through the sync layer (offline too).
        private func moveStop(_ job: ScheduleJob, _ place: StopPlace, from source: StopMoveUndo.Source) {
            guard let company = session.company, let day else { return }
            // Reorder: the row goes to its new place now; the save follows.
            if source == .reorder, let route = day.route,
                let order = reorderedToDo(
                    shownJobs(day, route), jobId: job.id, to: place, routeTech: day.techId, today: day.ctx.today,
                    timeZone: day.ctx.timeZone)
            {
                withAnimation(ReorderMotion.animation(reduceMotion: reduceMotion)) { pendingOrder = order }
            }
            do {
                guard
                    let undo = try moveTodayStop(
                        sync, companyId: company.id, ctx: day.ctx, team: day.team, techId: day.techId, jobId: job.id,
                        to: place, source: source, drive: drive)
                else {
                    // Not made: the row slides back.
                    withAnimation(ReorderMotion.animation(reduceMotion: reduceMotion)) { pendingOrder = nil }
                    return
                }
                if source == .reorder {
                    moveNote = (undo.text, false)
                    AccessibilityNotification.Announcement(undo.text).post()
                } else {
                    moveNote = nil
                    withAnimation(Motion.smooth) { moved = undo }
                }
            } catch {
                withAnimation(ReorderMotion.animation(reduceMotion: reduceMotion)) { pendingOrder = nil }
                moveNote = (userMessage(error), true)
                AccessibilityNotification.Announcement(userMessage(error)).post()
            }
        }

        /// Undo: the rows the move changed back to their saved values.
        private func undoMove(_ undo: StopMoveUndo) {
            guard let company = session.company else { return }
            do {
                try undo.undo(sync, companyId: company.id)
                withAnimation(Motion.smooth) { moved = nil }
            } catch {
                moveNote = (userMessage(error), true)
            }
        }

        /// Today's day, read from the phone's database off the main thread; the last one stays on
        /// screen until it's ready. A stop marked done slides away; a new person's day (Whose Day)
        /// shows at once, without animating the whole page while the menu closes.
        private func reload() async {
            guard let company = session.company, let user = session.user else { return }
            let before = day
            let (store, kv, wanted, drive) = (sync.store, sync.kv, techId, drive)
            let next = await Task.detached(priority: .userInitiated) {
                TodayDay(store: store, kv: kv, company: company, userId: user.id, wanted: wanted, drive: drive)
            }.value
            guard !Task.isCancelled else { return }
            // The stop the day was on, now done (here, on the job page, on the Lock Screen, or on
            // another phone): the card moves straight on, with its check for a moment, and the
            // banner offers Undo (owner, 2026-10-20: gestures spec section 9).
            let completed = before.flatMap { b -> ScheduleJob? in
                guard b.techId == next.techId, b.ctx.today == next.ctx.today, let id = b.hero()?.currentId,
                    b.route?.jobs.first(where: { $0.id == id })?.doneOn(b.ctx.today) == false
                else { return nil }
                return next.route?.jobs.first { $0.id == id && $0.doneOn(next.ctx.today) }
            }
            // Back to now when the day changes, or a stop is started or completed.
            let reset =
                before.map { b in
                    b.techId != next.techId || b.ctx.today != next.ctx.today
                        || b.heroStops.map { "\($0.id)|\($0.status)|\($0.stopDoneOn ?? "")" }
                            != next.heroStops.map { "\($0.id)|\($0.status)|\($0.stopDoneOn ?? "")" }
                } ?? false
            let animates = before.map { $0.techId == next.techId } ?? false
            withAnimation(animates ? Motion.snappy : nil) {
                day = next
                // The day read again has the saved order: Reorder's own order isn't needed.
                pendingOrder = nil
                if reset { viewing = nil }
                if let completed, !reduceMotion { flash = completed.id }
            }
            if let completed {
                undoJob = next.mine && todayUndo(completed, day: next.ctx.today) != nil ? completed.id : nil
                banner = ResultBanner(
                    kind: .success, title: "\(completed.customerName) done", undoable: undoJob != nil)
            }
            // Pools on today's stops never looked up on the map: ask for them in the background.
            MissingPins.find(
                next.route?.jobs ?? [], companyId: company.id, queue: app.locate, api: app.api, sync: sync)
            // A Live Activity button for a stop not on my route today: its job page instead.
            if let request = app.stopRequest, let day, day.mine,
                !(day.route?.jobs.contains { $0.id == request.jobId } ?? false)
            {
                app.stopRequest = nil
                openRoute(.job(request.jobId))
            }
        }
    }

    /// What Today shows for one person's day, worked out once when the data changes (off the
    /// main thread), never in a view's body.
    struct TodayDay: Sendable, Equatable {
        /// Each read of the day is a new value; views compare this, not every field, so a row
        /// redraws only when the day was read again (gestures spec section 6).
        let token = UUID()
        var ctx: ScheduleContext
        var techs: [TeamMember]
        /// The whole shop, for moves.
        var team: [TeamMember]
        var techId: String
        var route: DayRoute?
        /// The owner's Team on Today: each tech with stops today (owner, 2026-10-22).
        var teamRows: [TeamTodayRow] = []
        /// Whether the Team shows: another tech has stops today.
        var showTeam: Bool { teamRows.contains { $0.id != ctx.userId } }
        var mapsApp: MapsApp
        var lineActive: Bool
        /// The cleanings due soon at each stop, by job (owner, 2026-10-19).
        var cleanings: [String: [VisitCleaning]] = [:]
        /// The server looks addresses up, so "Not on map" can show (`MapLookups`).
        var routing = false
        /// The stops as Today's card reads them (core `todayHero`, owner 2026-10-20).
        var heroStops: [HeroStop] = []
        /// "Today: 8 pools · 3 reports sent" once every stop is done (core `endOfDay`).
        var wrapUp: String?
        /// No stops today: the next day with stops, up to two weeks out (owner, 2026-10-29).
        var nextDay: NextDayCard?
        /// The card for the stop the day is on, worked out once (`hero(viewing:)`).
        private var restingHero: TodayHero?
        /// The card for each other stop, worked out once off the main thread too, so swiping the
        /// card never computes a stop's card while the finger moves (owner, 2026-10-21: Today
        /// "freezes").
        private var viewedHeroes: [String: TodayHero] = [:]

        init(
            store: LocalStore, kv: KeyValue, company: CompanyContext, userId: String, wanted: String?, drive: DriveTimes
        ) {
            ctx = scheduleContext(store, company: company, userId: userId)
            let team = teamMembers(store, kv: kv, companyId: company.id, userId: userId)
            self.team = team
            let jobs = scheduleJobs(store, companyId: company.id)
            let loaded = loadRoutes(jobs, ctx: ctx, dates: [ctx.today], team: team, drive: drive)
            let today = ctx.today
            // Whose day, in the Schedule's order (core scheduleOrder: the shop's saved order, else
            // Me first, then A to Z).
            techs = scheduleTeam(
                team.filter { $0.active || loaded.routes[routeKey($0.id, today)] != nil }, me: userId)
            let pick = wanted ?? userId
            techId = ctx.isManager && techs.contains { $0.id == pick } ? pick : userId
            route = loaded.routes[routeKey(techId, ctx.today)]
            if route?.jobs.isEmpty ?? true {
                nextDay = try? nextDayCard(
                    upcomingStops(jobs, techId: techId, today: ctx.today, timeZone: ctx.timeZone), today: ctx.today,
                    timeZone: ctx.timeZone)
            }
            // The owner's Team (owner, 2026-10-22: techs' progress live): each tech with stops
            // today, their ring, the stop they're on and the last one done.
            if ctx.isManager && techs.count > 1 {
                let c = ctx
                teamRows = techs.compactMap { m -> TeamTodayRow? in
                    guard let r = loaded.routes[routeKey(m.id, today)], !r.jobs.isEmpty else { return nil }
                    let day = techDayProgress(
                        r.jobs.enumerated().map { i, job in
                            TeamStop(
                                customer: job.customerName, done: job.doneOn(today),
                                durationMin: job.minutes(c.settings), driveMin: r.summary.legs[routeIndex: i],
                                onSite: job.status == .inProgress, doneAt: job.stopDoneAt)
                        })
                    let last = day.lastDone.map { l in
                        lastDoneLine(l.customer, l.at.map { formatTime($0, timeZone: c.timeZone) })
                    }
                    return TeamTodayRow(
                        id: m.id, label: m.id == userId ? "Me" : m.name, color: m.color, day: day, lastDone: last)
                }
            }
            cleanings = dayCleanings(store, companyId: company.id, stops: route?.jobs ?? [], today: ctx.today)
            mapsApp = MapsApp(kv)
            lineActive = companyLine(store, companyId: company.id)?.status == "active"
            routing = MapLookups.on(kv, company: try? store.get("company", company.id))
            heroStops = dayHeroStops(store, companyId: company.id, stops: route?.jobs ?? [], cleanings: cleanings)
            restingHero = try? todayHero(stops: heroStops, today: ctx.today, timeZone: ctx.timeZone)
            wrapUp = dayWrapUp(store, stops: route?.jobs ?? [], today: ctx.today, timeZone: ctx.timeZone)
            for stop in heroStops where stop.id != restingHero?.stopId {
                if let hero = try? todayHero(
                    stops: heroStops, today: ctx.today, timeZone: ctx.timeZone, viewing: stop.id)
                {
                    viewedHeroes[stop.id] = hero
                }
            }
        }

        static func == (a: TodayDay, b: TodayDay) -> Bool { a.token == b.token }

        func name(_ id: String) -> String { techs.first { $0.id == id }?.name ?? "Teammate" }

        var mine: Bool { techId == ctx.userId }

        /// The card at the top (owner, 2026-10-20; docs/plans/today-hero.md): the Live Activity's
        /// rule, so the Lock Screen and the card pick the same stop. `viewing` is a stop the tech
        /// swiped or tapped to (only the card changes; the Now row and the Live Activity follow
        /// the stop the day is on).
        func hero(viewing: String? = nil) -> TodayHero? {
            guard let viewing, viewing != restingHero?.stopId else { return restingHero }
            if let hero = viewedHeroes[viewing] { return hero }
            return try? todayHero(stops: heroStops, today: ctx.today, timeZone: ctx.timeZone, viewing: viewing)
        }

        /// The stop you're on: the card's (Mark Complete moves it on).
        var next: ScheduleJob? {
            guard let id = hero()?.stopId else { return nil }
            return route?.jobs.first { $0.id == id }
        }

        /// Where this day starts: home for someone who starts there, else the shop.
        var startLabel: RouteStartLabel { ctx.start(for: techId).label }
        /// Where this day ends: home for someone who ends there, else the shop (the drive back).
        var endLabel: RouteStartLabel { ctx.start(for: techId).end.label }

        /// Whether each stop, in route order, is on the map (drive times count it).
        private var located: [Bool] {
            (route?.jobs ?? []).map { !((routing && $0.mapMissing) || $0.location == nil) }
        }

        /// The drive chip's minutes on each stop, in route order (docs/design/
        /// 2026-10-21-schedule-tile.md, Today): the first from the start, nil where it isn't known.
        var driveChips: [Int?] {
            guard let route else { return [] }
            return StopDrive.chips(
                legs: route.summary.legs, located: located, startLocated: ctx.start(for: techId).at != nil)
        }

        /// The block's last line, "35 min back to the shop" (or "back home"); nil when there's none.
        var driveHomeText: String? {
            guard let route,
                let min = StopDrive.home(
                    backMin: route.summary.backLegMin, located: located,
                    startLocated: ctx.start(for: techId).end.at != nil)
            else { return nil }
            return "\(durationLabel(min)) \(backLegLabel(endLabel))"
        }

        /// The drive to a stop, from the day's start or the stop before it.
        func leg(_ job: ScheduleJob) -> Int {
            guard let route, let i = route.jobs.firstIndex(where: { $0.id == job.id }) else { return 0 }
            return route.summary.legs[routeIndex: i] ?? 0
        }

        var directions: URL? {
            guard let route, !route.jobs.isEmpty else { return nil }
            return dayDirections(
                app: mapsApp, origin: ctx.origin(for: techId),
                stops: route.jobs.map { (place: $0.place, done: $0.doneOn(ctx.today)) })
        }

        /// Why a stop keeps its place (started, locked, done), or nil when it can move.
        func lock(_ job: ScheduleJob) -> StopLock? {
            todayStopLock(job, routeTech: techId, today: ctx.today, timeZone: ctx.timeZone)
        }

        /// Whether the stop can go there: techs on their own day, owners and admins on any.
        func canPlace(_ job: ScheduleJob, _ place: StopPlace) -> Bool {
            guard canReorderDay(ctx, techId: techId), let route else { return false }
            return reorderIndex(
                route.jobs, jobId: job.id, to: place, routeTech: techId, today: ctx.today, timeZone: ctx.timeZone)
                != nil
        }

        /// Whether any stop can change places (Reorder shows).
        var reorderable: Bool {
            (route?.jobs ?? []).contains { canPlace($0, .later) || canPlace($0, .up) }
        }
    }

    /// A stop on Today (spec 5.1; owner, 2026-10-19: "keep these cards on Today collapsed except
    /// for the job you are on"): one row (the number, or a green check when done; the time, the
    /// customer, the state, a chevron) that opens to the address, cleanings, access notes, Mark
    /// Complete, and call and On My Way; the customer's name links to the job. The stop you're on
    /// is ringed and marked Now, and starts closed, since the card above shows it (2026-10-20). A
    /// Live Activity button opens its stop here and does it.
    /// Website components/today-stop.tsx.
    struct TodayStopCard: View, Equatable {
        var number: Int
        var job: ScheduleJob
        var day: TodayDay
        var leg: Int
        /// The drive chip's minutes at line 1's end; nil, no chip (the drive isn't known).
        var drive: Int?
        var isNext: Bool
        /// Do Later and its Undo (docs/plans/today-reorder.md).
        var moves: StopMoves
        /// Do Later just done on this stop: "Moved." and Undo, for 5 seconds (compared, so the row
        /// redraws when it shows and goes).
        var undoShown: StopMoveUndo?

        /// A row redraws only when its own stop, its place, the day it was read from, or its
        /// Undo changes.
        nonisolated static func == (a: TodayStopCard, b: TodayStopCard) -> Bool {
            a.number == b.number && a.job == b.job && a.leg == b.leg && a.drive == b.drive && a.isNext == b.isNext
                && a.day == b.day
                && a.undoShown == b.undoShown
        }
        @State private var open: Bool?
        /// Message's text from the phone, addressed to the customer (`StopText`).
        @State private var phoneText: ComposeText?
        @Environment(AppEnvironment.self) private var app
        @Environment(Session.self) private var session
        @Environment(\.openRoute) private var openRoute
        @Environment(\.openURL) private var openURL
        @Environment(SyncService.self) private var sync
        @Environment(\.accessibilityReduceMotion) private var reduceMotion

        var body: some View {
            let done = job.doneOn(day.ctx.today)
            let expanded = open ?? false
            // No row swipes and no touch-and-hold menu (owner, 2026-10-21: Today had "too many
            // gestures"): a tap opens the row, and its buttons (Mark Complete, Do Later, Call,
            // Message, the address for directions, the name for the job) do the rest.
            // Its own soft card (owner, 2026-12-13: one card per stop, not one block); the stop
            // you're on is marked Now.
            rowContent(done: done, expanded: expanded)
                .card(padding: 0)
                .background {
                    // The Live Activity's On My Way for this stop (nothing on screen; owner, 2026-10-20).
                    if day.mine && !done { OnMyWayTrigger(job: job, day: day, leg: leg) }
                }
                .composeTextSheet($phoneText)
                .onChange(of: app.stopRequest, initial: true) { _, request in
                    guard let request, request.jobId == job.id else { return }
                    open = true
                    // Its button does it; when it isn't there (done, or not my day), it's done with.
                    let done = job.doneOn(day.ctx.today)
                    let handled =
                        request.action == .onMyWay
                        ? !done && day.mine : !done && markStopTitle(job, day: day.ctx.today) != nil
                    if !handled { app.stopRequest = nil }
                }
                .zoomSource(job.id)
        }

        /// Whether Do Later can move this stop (it isn't done, and isn't last already).
        private func canDoLater(done: Bool) -> Bool { !done && day.canPlace(job, .later) }

        /// A blank text to this stop's customer, as the card's Message (`StopTextRoute`): their
        /// conversation or New Message to them from the company number, else from the phone.
        private func message(_ phone: String) {
            guard let company = session.company else { return }
            guard
                let route = StopTextRoute.decide(
                    lineActive: day.lineActive, customerId: job.customerId, phone: phone,
                    conversations: day.lineActive ? conversations(sync.store, companyId: company.id) : [])
            else { return }
            StopText.open(route, openRoute: openRoute, openURL: openURL) { phoneText = $0 }
        }

        private func call(_ phone: String) {
            if let url = URL(string: "tel:\(phone.filter { $0.isNumber || $0 == "+" })") { openURL(url) }
        }

        private func rowContent(done: Bool, expanded: Bool) -> some View {
            VStack(alignment: .leading, spacing: 0) {
                // The row (number, time, chevron) opens and closes the card; the customer's name is
                // the link to the job, open or closed (owner, 2026-10-20; no Open Job button).
                summary(done: done, expanded: expanded)
                    .onTapGesture { toggle(expanded) }
                    .accessibilityElement(children: .combine)
                    .accessibilityAddTraits(.isButton)
                    .accessibilityLabel(stopLabel(done: done))
                    .accessibilityValue(expanded ? "Expanded" : "Collapsed")
                    .accessibilityHint(expanded ? "Folds the stop" : "Shows the address and buttons")
                    .accessibilityAction { toggle(expanded) }
                    .accessibilityAction(named: "Open Job") { openRoute(.job(job.id)) }
                // Line 2: the pills that sat at line 1's end (Now, the status, the lock), then the
                // pool's access notes (gate code, which gate, dogs), open or closed (owner,
                // 2026-10-20): one line closed, all of it open; gone once done. A tile with neither
                // stays one line.
                let notes = done ? nil : job.accessNotes?.trimmingCharacters(in: .whitespacesAndNewlines)
                let note = notes?.isEmpty == false ? notes : nil
                let status = !isNext && job.status != .scheduled
                // The lock shows on the Now stop too, as on the website and Android.
                let lock = lockTag(job)
                if isNext || status || lock != nil || note != nil || job.sample {
                    HStack(alignment: .firstTextBaseline, spacing: 6) {
                        if isNext || status || lock != nil || job.sample {
                            HStack(alignment: .firstTextBaseline, spacing: 6) {
                                if job.sample { SamplePill() }
                                if isNext { NowPill() }
                                // Most stops are scheduled; the chip shows other states. The Now
                                // row shows only "Now": the card above says the rest
                                // (docs/design/2026-10-20-today-card.md).
                                if status { StatusChip(status: job.status) }
                                if let lock { LockTagLabel(tag: lock) }
                            }
                            .fixedSize()
                            .opacity(done ? 0.7 : 1)
                            .accessibilityElement(children: .combine)
                        }
                        if let note {
                            HStack(alignment: .firstTextBaseline, spacing: 6) {
                                Image(systemName: "key.fill")
                                    .font(.system(size: 15))
                                    .foregroundStyle(Color.warning)
                                    .accessibilityHidden(true)
                                Text(note)
                                    .lineLimit(expanded ? nil : 1)
                                    .fontWeight(.medium)
                                    .foregroundStyle(Color.text)
                            }
                            .accessibilityElement(children: .ignore)
                            .accessibilityLabel(CleaningText.accessSpoken(note))
                        }
                    }
                    .textRole(.secondary)
                    .padding(.leading, 52)
                    .padding(.trailing, 12)
                    .padding(.bottom, expanded ? 4 : 10)
                    .padding(.top, -4)
                    .frame(maxWidth: .infinity, alignment: .leading)
                }
                if expanded {
                    VStack(alignment: .leading, spacing: 4) {
                        AddressButton(place: job.place, notOnMap: day.routing && job.mapMissing)
                        if !done, let cleanings = day.cleanings[job.id] {
                            FlowRow(spacing: 16) { ForEach(cleanings) { CleaningDueLabel(cleaning: $0) } }
                                .accessibilityElement(children: .contain)
                                .accessibilityLabel("Cleanings due")
                        }
                        buttons(done: done)
                    }
                    .padding(.horizontal, 12)
                    .padding(.bottom, 12)
                    .transition(.opacity)
                }
                // Do Later just done here: "Moved." and Undo, open or closed.
                if let undo = undoShown {
                    UndoRow(text: undo.text) { moves.undoMove(undo) }
                        .padding(.horizontal, 12)
                        .padding(.bottom, 8)
                        .transition(.opacity)
                }
            }
        }

        private func toggle(_ expanded: Bool) {
            withAnimation(reduceMotion ? nil : .snappy(duration: 0.25)) { open = !expanded }
        }

        private func stopLabel(done: Bool) -> String {
            [
                "Stop \(number): \(job.customerName)", done ? "done" : nil, isNext ? "now" : nil,
                drive.map(StopDrive.spoken),
            ].compactMap { $0 }
                .joined(separator: ", ")
        }

        private func summary(done: Bool, expanded: Bool) -> some View {
            HStack(spacing: 8) {
                // As on the Schedule (owner, 2026-11-06): the number alone.
                StopNumberMark(number: number, done: done, current: isNext)
                HStack(spacing: 8) {
                    Text(formatTime(job.scheduledStart, timeZone: day.ctx.timeZone))
                        .font(.custom(BrandFonts.Weight.bold.rawValue, size: 17, relativeTo: .body))
                        .monospacedDigit()
                        .foregroundStyle(Color.text)
                        // Never squeezed by the name beside it.
                        .lineLimit(1).fixedSize()
                    Button {
                        openRoute(.job(job.id))
                    } label: {
                        Text(job.customerName + " ›")
                            .textRole(.bodyEmphasis)
                            .foregroundStyle(Color.link)
                            .lineLimit(1)
                            .frame(minHeight: minTarget)
                            .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    // Only the drive chip and the chevron at line 1's end (the pills are on line 2).
                    if let drive { DriveChip(minutes: drive) }
                }
                .opacity(done ? 0.7 : 1)
                Image(systemName: "chevron.down")
                    .font(.system(size: 15, weight: .semibold))
                    .foregroundStyle(Color.textMuted)
                    .rotationEffect(.degrees(expanded ? 180 : 0))
                    .accessibilityHidden(true)
            }
            .padding(.horizontal, 12)
            .padding(.vertical, 8)
            .frame(minHeight: 56)
            .contentShape(Rectangle())
        }

        /// Complete (primary), or Reopen Visit or Mark Not Complete, and Do Later, then Message and
        /// Call, all on one line (owner, 2026-10-22: "I don't like these being on 2 rows"); only
        /// large text wraps them.
        private func buttons(done: Bool) -> some View {
            HStack(alignment: .top, spacing: 8) {
                VStack(alignment: .leading, spacing: 8) {
                    FlowRow(spacing: 8) {
                        if markStopTitle(job, day: day.ctx.today) != nil {
                            TodayMarkButton(job: job, day: day, inRow: true)
                        }
                        if canDoLater(done: done) && undoShown == nil {
                            Button(TodayReorderText.doLater) { moves.doLater(job, .row) }
                                .buttonStyle(.secondary(size: .compact))
                                .accessibilityLabel("\(TodayReorderText.doLater), \(job.customerName)")
                                .accessibilityHint("Moves the stop after the last one")
                        }
                    }
                }
                Spacer(minLength: 0)
                if !done, let phone = job.customerPhone {
                    // Call and Message as round buttons (contact actions), the row's only way to
                    // reach them now that it has no swipes or menu (owner, 2026-10-21).
                    HStack(spacing: 8) {
                        RoundIconButton(systemImage: "message", label: "Message \(job.customerName)") {
                            message(phone)
                        }
                        RoundIconButton(systemImage: "phone", label: "Call \(job.customerName), \(phone)") {
                            call(phone)
                        }
                    }
                }
            }
            .padding(.top, 8)
        }
    }

    /// Mark Complete on a Today stop (owner, 2026-10-19: every stop on the day's route): a
    /// maintenance visit is completed; a leak or repair job's stop is done for the day, and its
    /// report and invoice still follow. When the shop wants the checklist or a photo first, it
    /// says so, with Open Job. A stop marked by mistake is marked not complete again, and a
    /// completed visit is reopened (owner, 2026-10-20: core `todayUndo`). When
    /// completing sends the visit report (Automatic shops), it asks first (owner, 2026-10-20).
    /// Website components/today-complete.tsx.
    struct TodayMarkButton: View {
        var job: ScheduleJob
        var day: TodayDay
        /// On Today's card: the card's pills, and the list's row does the Live Activity's Mark
        /// Complete (so it's done once).
        var onCard = false
        /// On the card, the last thing left (the checklist all done, owner 2026-10-22): the filled
        /// blue button.
        var filled = false
        /// On a stop's row: "Complete" and tighter pills, so the row's buttons fit on one line.
        var inRow = false
        @Environment(Session.self) private var session
        @Environment(AppEnvironment.self) private var app
        @Environment(SyncService.self) private var sync
        @Environment(\.openRoute) private var openRoute
        @State private var blocked: String?
        @State private var marked = 0
        @State private var askingSend = false

        var body: some View {
            let done = job.doneOn(day.ctx.today)
            VStack(alignment: .leading, spacing: 4) {
                if done {
                    // Reopen Visit on a completed visit, Mark Not Complete on a leak or repair stop.
                    if let undo = todayUndo(job, day: day.ctx.today) {
                        styled(Button(undo.label) { mark(complete: false) }, primary: false)
                            .accessibilityLabel(MarkStopText.spoken(undo.label, job.customerName))
                    }
                } else {
                    let title = inRow ? MarkStopText.completeShort : MarkStopText.complete
                    styled(Button(title) { complete() }, primary: true)
                        .accessibilityLabel(MarkStopText.spoken(MarkStopText.complete, job.customerName))
                }
                if let blocked {
                    InlineLinkText(text: blocked, link: MarkStopText.openJob) { openRoute(.job(job.id)) }
                        .textRole(.secondary)
                        .foregroundStyle(Color.fail)
                }
            }
            .haptic(.jobCompleted, trigger: marked)
            .alert(CompleteSendPrompt.title, isPresented: $askingSend) {
                Button(CompleteSendPrompt.cancel, role: .cancel) {}
                Button(CompleteSendPrompt.confirm) { mark(complete: true) }
                    .keyboardShortcut(.defaultAction)
            } message: {
                Text(CompleteSendPrompt.message(customer: job.customerName == "Customer" ? nil : job.customerName))
            }
            .onChange(of: app.stopRequest, initial: true) { _, request in
                // The Live Activity's Mark Complete, done here.
                guard !onCard, let request, request.jobId == job.id, request.action == .markComplete else { return }
                app.stopRequest = nil
                if !job.doneOn(day.ctx.today) { complete() }
            }
        }

        /// The list's primary and secondary pills, or the card's (`HeroButtonStyle`).
        @ViewBuilder private func styled(_ button: Button<Text>, primary: Bool) -> some View {
            if onCard {
                button.buttonStyle(HeroButtonStyle(filled: filled && primary))
            } else if primary {
                button.buttonStyle(.primary(size: inRow ? .compact : .regular))
            } else {
                button.buttonStyle(.secondary(size: inRow ? .compact : .regular))
            }
        }

        /// Mark Complete: a visit whose report goes out by itself asks first; otherwise one tap.
        private func complete() {
            guard let company = session.company else { return }
            if CompleteSendPrompt.asks(jobType: job.type, settings: company.settings),
                statusChangeBlock(.done, sync.store, settings: company.settings, jobId: job.id) == nil
            {
                askingSend = true
            } else {
                mark(complete: true)
            }
        }

        private func mark(complete: Bool) {
            guard let company = session.company else { return }
            do {
                blocked = try StopWrites.mark(
                    sync, companyId: company.id, settings: company.settings, jobId: job.id, complete: complete,
                    day: day.ctx.today, visitReports: app.visitReports)
                if let blocked {
                    AccessibilityNotification.Announcement(blocked).post()
                } else if complete {
                    marked += 1
                }
            } catch {
                blocked = userMessage(error)
            }
        }
    }

    /// An address in `link` (or muted, on the Schedule's stops), opening directions in the chosen
    /// maps app, with the warning symbol right after it when it wasn't found on the map.
    struct AddressButton: View {
        var place: MapPlace
        var muted = false
        var notOnMap = false
        @Environment(\.openURL) private var openURL
        @Environment(SyncService.self) private var sync

        var body: some View {
            Button {
                if let url = directionsURL(place, app: MapsApp(sync.kv)) { openURL(url) }
            } label: {
                HStack(spacing: 4) {
                    Text(place.address.isEmpty ? "Address" : place.address)
                        .foregroundStyle(muted ? Color.textMuted : Color.link)
                        .lineLimit(1)
                    // Left out of drive times until its address is found (owner, 2026-10-20).
                    if notOnMap { NotOnMapTag() }
                }
                .textRole(.secondary)
                .frame(minHeight: 28, alignment: .leading)
            }
            .buttonStyle(.plain)
            .accessibilityLabel(
                "\(place.address)\(notOnMap ? ", \(NotOnMap.title.lowercased())" : ""), directions in Maps")
        }
    }

    /// The plain muted line under the last stop's card: a house and "35 min back to the shop" (or
    /// "back home").
    struct TodayDriveHome: View {
        var text: String

        var body: some View {
            Label {
                Text(text)
            } icon: {
                Image(systemName: "house.fill").imageScale(.small).accessibilityHidden(true)
            }
            .font(.role(.footnote))
            .foregroundStyle(Color.textMuted)
            .padding(.horizontal, 20)
            .padding(.vertical, 4)
            .frame(maxWidth: .infinity, alignment: .leading)
        }
    }

    /// Shows the system share sheet over the top screen. False when there's no screen to show it on.
    @MainActor
    func presentShareSheet(_ text: String) -> Bool {
        let scene = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.first
        guard var top = scene?.keyWindow?.rootViewController else { return false }
        while let presented = top.presentedViewController { top = presented }
        let sheet = UIActivityViewController(activityItems: [text], applicationActivities: nil)
        sheet.popoverPresentationController?.sourceView = top.view
        top.present(sheet, animated: true)
        return true
    }

    /// The shop's cached live drive times between these points (a day old at most), read as the
    /// signed-in person. Empty (estimates) offline or on any error.
    @MainActor
    func cachedDriveTimes(_ app: AppEnvironment, companyId: String, keys: [String]) async -> DriveTimes {
        struct Args: Encodable {
            let targetCompany: String
            let fromKeys: [String]
            let toKeys: [String]

            enum CodingKeys: String, CodingKey {
                case targetCompany = "target_company"
                case fromKeys = "from_keys"
                case toKeys = "to_keys"
            }
        }
        struct Cached: Decodable {
            let fromKey: String
            let toKey: String
            let minutes: Int

            enum CodingKeys: String, CodingKey {
                case minutes
                case fromKey = "from_key"
                case toKey = "to_key"
            }
        }
        guard keys.count > 1, app.session.sync.status.phase != .offline else { return DriveTimes() }
        do {
            let rows: [Cached] = try await app.client.rpc(
                "cached_drive_times", params: Args(targetCompany: companyId, fromKeys: keys, toKeys: keys)
            ).execute().value
            return DriveTimes(
                known: Dictionary(
                    rows.map { ("\($0.fromKey)>\($0.toKey)", $0.minutes) }, uniquingKeysWith: { a, _ in a }))
        } catch {
            return DriveTimes()
        }
    }

    // MARK: - Weather

    /// The weather at the shop (spec 5.1): an icon, "**76°** Mostly Clear · High 85°".
    struct WeatherBadge: View {
        var weather: Weather
        /// On Today's water-blue band: white, the high at 92%.
        var onBand = false

        var body: some View {
            let main = onBand ? Color.white : Color.text
            let soft = onBand ? TodayHeroCard.soft : Color.textMuted
            HStack(spacing: 6) {
                WeatherIcon(kind: weather.kind, day: weather.isDaytime)
                    .stroke(main, style: StrokeStyle(lineWidth: 1.8, lineCap: .round, lineJoin: .round))
                    .frame(width: 24, height: 24)
                // One line: the icon says the conditions; VoiceOver reads them (owner, 2026-10-21).
                (Text("\(weather.tempF)°").fontWeight(.semibold)
                    + (weather.highF.map { Text(" · High \($0)°").foregroundStyle(soft) } ?? Text("")))
                    .foregroundStyle(main)
                    .monospacedDigit()
                    .lineLimit(1)
            }
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(weather.accessibilityLabel)
        }
    }

    /// The website's weather drawings (components/weather-badge.tsx) on a 24 artboard.
    struct WeatherIcon: Shape {
        var kind: String
        var day: Bool

        private static func circle(_ cx: Double, _ cy: Double, _ r: Double) -> String {
            "M\(cx - r) \(cy)a\(r) \(r) 0 1 0 \(2 * r) 0a\(r) \(r) 0 1 0 \(-2 * r) 0"
        }

        private static let sun =
            circle(12, 12, 4)
            + "M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"
        private static let moon = "M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"
        private static let cloud = "M7 18h10a4 4 0 0 0 .6-8A6 6 0 0 0 6 9.5 4.3 4.3 0 0 0 7 18z"
        private static let smallCloud = "M9 20h8a3.2 3.2 0 0 0 .5-6.4A4.8 4.8 0 0 0 8.3 13 3.5 3.5 0 0 0 9 20z"
        private static let lowCloud = "M7 15h10a4 4 0 0 0 .6-8A6 6 0 0 0 6 6.5 4.3 4.3 0 0 0 7 15z"

        var d: String {
            switch kind {
            case "clear": return day ? Self.sun : Self.moon
            case "partly":
                return day
                    ? Self.circle(9, 9, 3.2) + "M9 2.5v1.5M3.5 9H2M4.4 4.4l1 1M13.6 4.4l-1 1" + Self.smallCloud
                    : "M14 8.5A5.5 5.5 0 1 1 7 2.5a4.5 4.5 0 0 0 7 6z" + Self.smallCloud
            case "rain": return Self.lowCloud + "M8 18l-1 3M12 18l-1 3M16 18l-1 3"
            case "storm": return Self.lowCloud + "M13 15l-2.5 4h3L11 23"
            case "snow": return Self.lowCloud + "M8 19h.01M12 19h.01M16 19h.01M10 22h.01M14 22h.01"
            case "fog": return "M4 9h16M3 13h18M5 17h14"
            case "wind": return "M3 8h11a3 3 0 1 0-3-3M3 12h16a3 3 0 1 1-3 3M3 16h8"
            case "dust": return "M4 8h12M2 12h18M6 16h12M18 8h.01M22 16h.01"
            default: return Self.cloud
            }
        }

        func path(in rect: CGRect) -> Path {
            Path(cgPath(svg: d)).applying(CGAffineTransform(scaleX: rect.width / 24, y: rect.height / 24))
        }
    }

    extension Array {
        subscript(routeIndex index: Int) -> Element? { indices.contains(index) ? self[index] : nil }
    }

    /// Today while its day is read or first synced, laid out as the page is (owner, 2026-12-14:
    /// the skeletons should match the page; docs/design/2026-12-13-today-header.md): the date,
    /// then on the band the moment, the name and the figure, the type and the figure's label,
    /// then the white card over the band's foot, then two stops.
    struct TodaySkeleton: View {
        /// On the water-blue band (not while Reorder is on).
        var band = true
        /// The white card's top in Today's page, where the band ends 44 pt lower.
        var onCardTop: (CGFloat) -> Void = { _ in }

        var body: some View {
            let soft = band ? Color.white.opacity(0.16) : Color.fill
            let strong = band ? Color.white.opacity(0.22) : Color.fill
            VStack(alignment: .leading, spacing: 0) {
                // The date (Whose Day's pill comes with the day), 16 pt above the card's top line.
                Bone(width: 170, height: 15, tint: soft)
                    .padding(.vertical, 2)
                    .padding(.bottom, 16)
                VStack(alignment: .leading, spacing: 8) {
                    Bone(width: 120, height: 14, tint: soft)
                    HStack(spacing: 16) {
                        Bone(width: 190, height: 28, radius: 8, tint: strong)
                        Spacer(minLength: 0)
                        Bone(width: 72, height: 28, radius: 8, tint: strong)
                    }
                    HStack(spacing: 16) {
                        Bone(width: 140, height: 14, tint: soft)
                        Spacer(minLength: 0)
                        Bone(width: 48, height: 12, tint: soft)
                    }
                }
                .padding(.bottom, 20)
                // The white card: the address, the access line, a hairline, the Next line, the
                // main button and the round buttons, and the stop bar.
                VStack(alignment: .leading, spacing: 12) {
                    Bone(width: 230, height: 17)
                    Bone(width: 170, height: 15)
                    Rectangle().fill(Color.separator).frame(height: 0.5)
                    Bone(width: 130, height: 15)
                    HStack(spacing: 8) {
                        Bone(height: 50)
                        ForEach(0..<3, id: \.self) { _ in Bone(width: 44, height: 44) }
                    }
                    .padding(.top, 4)
                    HStack(spacing: 6) {
                        ForEach(0..<3, id: \.self) { _ in Bone(height: 4) }
                    }
                    .padding(.top, 4)
                }
                .card(TodayHeroCard.cardInsets, radius: TodayHeroCard.cardRadius)
                .onGeometryChange(for: CGFloat.self) {
                    $0.frame(in: .named(TodayBand.space)).minY
                } action: {
                    onCardTop($0)
                }
                .padding(.bottom, 24)
                VStack(spacing: 12) {
                    ForEach(0..<2, id: \.self) { i in
                        HStack(alignment: .top, spacing: 12) {
                            Bone(width: 32, height: 32)
                            VStack(alignment: .leading, spacing: 8) {
                                Bone(width: 80, height: 14)
                                Bone(width: i == 0 ? 200 : 150, height: 14)
                                Bone(width: 110, height: 18)
                            }
                            Spacer(minLength: 0)
                            Bone(width: 32, height: 32)
                        }
                        .padding(12)
                        .card(padding: 0)
                    }
                }
            }
            .accessibilityElement(children: .ignore)
            .accessibilityLabel("Loading today")
        }
    }
#endif
