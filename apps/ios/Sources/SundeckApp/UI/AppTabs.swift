#if os(iOS)
    import SundeckCore
    import SundeckSync
    import SwiftUI

    /// The app's sections, as the website's phone tab bar: Today, Jobs, Schedule, Messages, More.
    enum AppTab: String, Hashable, CaseIterable {
        case today, jobs, schedule, messages, more

        var title: String {
            switch self {
            case .today: "Today"
            case .jobs: "Jobs"
            case .schedule: "Schedule"
            case .messages: "Messages"
            case .more: "More"
            }
        }

        /// The website's drawing for the tab (spec 3.2).
        var symbol: TabSymbol {
            switch self {
            case .today: .today
            case .jobs: .jobs
            case .schedule: .schedule
            case .messages: .messages
            case .more: .more
            }
        }
    }

    /// Where the signed-in app is: the tab, each tab's stack, the editor sheet. Its actions for the
    /// environment (`openRoute`, `replaceRoute`, `openTab`, `openEditor`, `reauth`) are made
    /// once, so every body run of MainView passes the same ones: new closures each time read as a
    /// changed environment and redrew every screen and bar (with their menus) on each tab switch,
    /// push and sync.
    @MainActor @Observable
    final class MainNavigation {
        var tab: AppTab = .today
        var paths: [AppTab: NavigationPath] = [:]
        var editor: EditorSheet?
        var showReauth = false

        /// Pushes a screen on the current tab's stack.
        @ObservationIgnored private(set) var openRoute: (Route) -> Void = { _ in }
        /// Replaces the top screen of the current tab's stack.
        @ObservationIgnored private(set) var replaceRoute: (Route) -> Void = { _ in }
        /// Switches to a tab at its root.
        @ObservationIgnored private(set) var openTab: (AppTab) -> Void = { _ in }
        /// Opens a test or finding editor as a sheet.
        @ObservationIgnored private(set) var openEditor: (EditorSheet) -> Void = { _ in }
        /// Asks to sign in again (More, Settings).
        @ObservationIgnored private(set) var reauth: () -> Void = {}

        init() {
            openRoute = { [weak self] route in self?.push(route) }
            replaceRoute = { [weak self] route in self?.replaceTop(route) }
            openTab = { [weak self] next in self?.open(next) }
            openEditor = { [weak self] sheet in self?.editor = sheet }
            reauth = { [weak self] in self?.showReauth = true }
        }

        /// The tab's stack (empty when it has none yet).
        func path(_ tab: AppTab) -> NavigationPath { paths[tab] ?? NavigationPath() }

        func push(_ route: some Hashable, on tab: AppTab? = nil) {
            paths[tab ?? self.tab, default: NavigationPath()].append(route)
        }

        private func replaceTop(_ route: Route) {
            var path = paths[tab, default: NavigationPath()]
            if !path.isEmpty { path.removeLast() }
            path.append(route)
            paths[tab] = path
        }

        /// A tab at its root.
        func open(_ next: AppTab) {
            paths[next] = NavigationPath()
            tab = next
        }
    }

    /// The signed-in app: a tab bar, each tab with its own navigation stack, and the sheets
    /// presented over everything. The website's phone layout (owner, 2026-10-19).
    struct MainView: View {
        @Environment(Session.self) private var session
        @Environment(AppEnvironment.self) private var app
        /// The tab, the stacks and the editor, with the environment's actions made once.
        @State private var nav = MainNavigation()
        /// The short explanation before iOS asks to allow notifications (once, after sign-in).
        @State private var askNotifications = false
        /// Unread conversations, the Messages tab's badge.
        @State private var unread = 0
        /// Activity since this person last opened it: the dot on More (ActivityScreen.swift).
        @State private var activity = ActivityBadge()
        /// Job rows and stop cards zoom into the job page.
        @Namespace private var zoom
        @Environment(SyncService.self) private var sync

        var body: some View {
            TabView(selection: $nav.tab) {
                Tab(value: AppTab.today) {
                    stack(.today) { TodayScreen() }
                } label: {
                    tabLabel(.today)
                }
                Tab(value: AppTab.jobs) {
                    stack(.jobs) { JobsView() }
                } label: {
                    tabLabel(.jobs)
                }
                Tab(value: AppTab.schedule) {
                    stack(.schedule) { ScheduleScreen() }
                } label: {
                    tabLabel(.schedule)
                }
                // No Messages without Text and Call Customers (owner, 2026-11-23): Today, Jobs,
                // Schedule and More, as on the website and Android.
                if session.company?.canContact ?? true {
                    Tab(value: AppTab.messages) {
                        stack(.messages) { ContactOnly { MessagesScreen() } }
                    } label: {
                        tabLabel(.messages)
                    }
                    .badge(badgeText(unread).map { Text($0) })
                }
                Tab(value: AppTab.more) {
                    stack(.more) { MoreScreen(showReauth: nav.reauth) }
                } label: {
                    tabLabel(.more)
                }
            }
            .tint(Color.link)
            // The tab bar stays full size while scrolling (owner, 2026-10-21: "The nav bar still
            // shrinks on 'Wrap Up'"): iOS 26 minimizes it on scroll by default, and the Next
            // Step bar sits on it on the job page.
            .modifier(SteadyTabBar())
            .environment(\.zoomNamespace, zoom)
            .environment(activity)
            // Turned off while on Messages: back to Today.
            .onChange(of: session.company?.canContact ?? true) { _, can in
                if !can && nav.tab == .messages { nav.tab = .today }
            }
            // The badges, re-read after each sync in a view of their own, so MainView's body
            // doesn't read the sync's revision.
            .background { MainBadges(unread: $unread, activity: activity) }
            // The same actions on every body run (MainNavigation).
            .environment(\.openRoute, nav.openRoute)
            .environment(\.replaceRoute, nav.replaceRoute)
            .environment(\.openTab, nav.openTab)
            .environment(\.openEditor, nav.openEditor)
            .sheet(item: $nav.editor) { sheet in
                switch sheet {
                case .test(let jobId, let testId, let typeId, let componentId):
                    TestEditor(jobId: jobId, testId: testId, typeId: typeId, componentId: componentId)
                case .finding(let jobId, let findingId, let componentId):
                    FindingEditor(jobId: jobId, findingId: findingId, componentId: componentId)
                }
            }
            .sheet(isPresented: $nav.showReauth) { ReauthView() }
            .onChange(of: app.link, initial: true) { _, link in
                guard let link else { return }
                app.link = nil
                // The same link twice at once (URL and restore at a cold start) is done once.
                guard app.linkGate.accept(link) else { return }
                // Unsaved changes open: "Discard changes?" first (owner, 2026-10-20).
                if let now = app.unsavedEdits.arrive(link) { open(now) }
            }
            .onChange(of: app.unsavedEdits.released) { _, _ in
                if let link = app.unsavedEdits.takeReleased() { open(link) }
            }
            // Asked here when the unsaved editor is a screen, not a sheet (a sheet asks itself).
            .confirmationDialog(
                DiscardText.title,
                isPresented: Binding(
                    get: { app.unsavedEdits.heldLink != nil && !app.unsavedEdits.anySheet },
                    // Closed without a choice (after the buttons have run): keep editing.
                    set: { if !$0 { Task { @MainActor in app.unsavedEdits.keepEditing() } } }),
                titleVisibility: .visible
            ) {
                Button(DiscardText.discard, role: .destructive) { app.unsavedEdits.discardForLink() }
                Button(DiscardText.keepEditing, role: .cancel) { app.unsavedEdits.keepEditing() }
            }
            .task {
                try? await Task.sleep(for: .seconds(1))
                if await NotificationPermission.shouldAsk(app.push) { askNotifications = true }
            }
            .alert(NotificationAskText.title, isPresented: $askNotifications) {
                Button(NotificationAskText.later, role: .cancel) { app.push.asked = true }
                Button(NotificationAskText.allow) {
                    app.push.asked = true
                    Task { await NotificationPermission.request() }
                }
                .keyboardShortcut(.defaultAction)
            } message: {
                Text(NotificationAskText.message)
            }
        }

        /// A tapped notification or Open Job: the job page on the current tab, or the conversation
        /// in Messages.
        private func open(_ link: AppLink) {
            nav.editor = nil
            switch link {
            case .job(let id):
                nav.push(Route.job(id))
            case .conversation(let id):
                guard session.company?.canContact ?? true else { return }
                var path = NavigationPath()
                path.append(MessagesRoute.conversation(id))
                nav.paths[.messages] = path
                nav.tab = .messages
            case .dayStart(let id):
                // The start of the day: Today, then its first stop when it's still on the phone.
                nav.open(.today)
                if let row = (try? sync.store.get("job", id)) ?? nil, row["deleted_at"]?.string == nil {
                    nav.push(Route.job(id), on: .today)
                }
            case .stop(let id, let action):
                // A Live Activity button: Today, on that stop, which does it there (owner, 2026-10-20).
                nav.open(.today)
                app.stopRequest = StopRequest(jobId: id, action: action)
            }
        }

        /// A tab's icon (filled when selected, as on the website) over its name.
        private func tabLabel(_ item: AppTab) -> some View {
            Label {
                Text(item.title)
            } icon: {
                Image(uiImage: tabIcon(item))
            }
            .accessibilityLabel(
                [
                    item.title, item == .messages ? unreadAccessibilityText(unread) : nil,
                    item == .more && activity.unread ? activityDotLabel : nil,
                ].compactMap { $0 }
                    .joined(separator: ", "))
        }

        /// The tab's drawing; More with a dot while there is new activity.
        private func tabIcon(_ item: AppTab) -> UIImage {
            let image = item.symbol.image(filled: nav.tab == item)
            return item == .more && activity.unread ? DottedTabIcon.image(image, filled: nav.tab == item) : image
        }

        /// A tab's navigation stack, with every screen a tab can push: the app's routes, and the
        /// Messages and More screens' own (pushed by their links from any tab).
        private func stack<Root: View>(_ tab: AppTab, @ViewBuilder root: () -> Root) -> some View {
            NavigationStack(path: Binding(get: { nav.path(tab) }, set: { nav.paths[tab] = $0 })) {
                root()
                    .usageScreen("/\(tab.rawValue)")
                    // Only the tab's own page has the logo on its bar's leading edge
                    // (RootTitle.swift). Screens pushed onto the stack have Back there.
                    .environment(\.brandInBar, true)
                    .navigationDestination(for: Route.self) { route in
                        destination(route).usageScreen(route.usagePath)
                    }
                    .navigationDestination(for: MessagesRoute.self) {
                        MessagesDestination(route: $0).usageScreen($0.usagePath)
                    }
                    .navigationDestination(for: MoreRoute.self) {
                        MoreDestination(route: $0, showReauth: nav.reauth).usageScreen($0.usagePath)
                    }
            }
            .environment(\.zoomScope, tab.rawValue)
        }

        /// The screen a route opens.
        @ViewBuilder private func destination(_ route: Route) -> some View {
            switch route {
            // A standalone quote's job opens its Quote screen (an old link, Activity, search).
            case .job(let id): JobOrQuoteScreen(jobId: id).zoomDestination(id)
            case .jobSection(let id, let section):
                JobOrQuoteScreen(jobId: id, section: section).zoomDestination(id)
            case .sync:
                SettingsView(showReauth: nav.reauth)
            case .messages(let route): MessagesDestination(route: route)
            case .more(let route): MoreDestination(route: route, showReauth: nav.reauth)
            case .component(let jobId, let componentId):
                ComponentScreen(jobId: jobId, componentId: componentId)
            case .signature(let jobId, let quoteId): SignatureScreen(jobId: jobId, quoteId: quoteId)
            case .review(let jobId): ReviewScreen(jobId: jobId)
            case .newJob(let back): NewJobRoute(back: back)
            case .issue(let id): IssueScreen(issueId: id)
            case .newQuote(let back, let customerId): NewQuoteRoute(back: back, customerId: customerId)
            case .quote(let id): QuoteScreen(quoteId: id)
            }
        }
    }

    /// The Messages tab's unread count and More's activity dot, read again after each sync. Its own
    /// view, so only it (not MainView and every tab under it) redraws when the sync's revision
    /// changes; MainView redraws only when a badge does.
    private struct MainBadges: View {
        @Binding var unread: Int
        var activity: ActivityBadge
        @Environment(Session.self) private var session
        @Environment(SyncService.self) private var sync
        @Environment(AppEnvironment.self) private var app

        var body: some View {
            Color.clear
                .accessibilityHidden(true)
                .task(id: "\(sync.revision)|\(session.company?.id ?? "")") {
                    guard let company = session.company else { return }
                    // Read off the main thread, as Today's day is.
                    let store = sync.store
                    let count = await Task.detached(priority: .utility) {
                        conversations(store, companyId: company.id).filter(\.unread).count
                    }.value
                    guard !Task.isCancelled else { return }
                    if unread != count { unread = count }
                }
                // Asked of the server after each sync (online only; offline the dot stays as it was).
                .task(id: "\(sync.revision)|\(session.company?.id ?? "")|activity") {
                    guard let company = session.company else { return }
                    if let now = await ActivityServer.unread(app.client, company: company.id), activity.unread != now {
                        activity.unread = now
                    }
                }
        }
    }

    /// Keeps iOS 26's Liquid Glass tab bar full size while a page scrolls.
    private struct SteadyTabBar: ViewModifier {
        func body(content: Content) -> some View {
            if #available(iOS 26, *) {
                content.tabBarMinimizeBehavior(.never)
            } else {
                content
            }
        }
    }
#endif
