#if os(iOS)
    import SundeckCore
    import SundeckSync
    import SwiftUI

    // More › Settings (spec 5.12; website app/(office)/settings). Managers only. The index lists
    // the shop's pages in their groups, built in the app (owner, 2026-10-20: "From the app, do
    // not link to the website"): read from synced rows and written through the sync layer, and
    // Phone and Texting through /api/phone. Payments opens Stripe's onboarding on the website;
    // Import stays on a computer.

    struct ShopSettingsScreen: View {
        @Environment(Session.self) private var session
        @State private var browser: BrowserPage?
        @State private var importNote = false
        /// Search Settings (owner, 2026-11-27), as iOS Settings has: typing replaces the list with
        /// the pages that match, each saying which setting matched (core SettingsSearch.swift).
        @State private var query = ""

        var body: some View {
            let company = session.company
            let services = company?.services ?? .both
            let manager = isManagerRole(company?.role)
            let groups = settingsGroups(services)
            let searching = manager && !searchWords(query).isEmpty
            let results = searching ? searchSettings(query, groups.flatMap { $0.pages.map(\.rawValue) }) : []
            List {
                if !manager {
                    Section {
                        Notice(kind: .warning, text: settingsTechNotice(company?.name ?? "your shop")).plainListRow()
                    }
                } else if searching {
                    if !results.isEmpty {
                        Section {
                            ForEach(results, id: \.key) { result in
                                if let page = SettingsPage(rawValue: result.key) {
                                    row(page, title: result.label, detail: result.match)
                                }
                            }
                        }
                    }
                } else {
                    ForEach(groups, id: \.title) { group in
                        Section {
                            ForEach(group.pages, id: \.self) { page in
                                row(page, title: page.title, detail: page.detail(services))
                            }
                        } header: {
                            SectionLabel(group.title)
                        }
                    }
                }
            }
            .groupedList()
            .overlay {
                if searching && results.isEmpty {
                    ContentUnavailableView(settingsNoResults(query), systemImage: "magnifyingglass")
                }
            }
            .modifier(SettingsSearchField(query: $query, shown: manager))
            .navigationTitle("Settings")
            .navigationBarTitleDisplayMode(.large)
            .browserSheet($browser)
            .alert("Import from a Computer", isPresented: $importNote) {
                Button("OK") {}
            } message: {
                Text("Import customers from a spreadsheet at sundeckpro.com, in Settings › Import Customers.")
            }
        }

        @ViewBuilder private func row(_ page: SettingsPage, title: String, detail: String?) -> some View {
            let label = ListRow(title, detail: detail)
            if page.isNative {
                NavigationLink(value: MoreRoute.settingsPage(page)) { label }
                    .surfaceRow()
                    .listRowInsets(EdgeInsets(top: 0, leading: 0, bottom: 0, trailing: 16))
            } else {
                Button {
                    if page == .importCustomers { importNote = true } else { browser = .site(page.webPath) }
                } label: {
                    ListRow(title, detail: detail, chevron: true)
                }
                .buttonStyle(.row)
                .surfaceRow()
                .listRowInsets(EdgeInsets())
                .accessibilityHint(page == .importCustomers ? "" : "Opens the website")
            }
        }
    }

    /// The standard iOS search field on Settings, for owners and admins (techs see a notice).
    private struct SettingsSearchField: ViewModifier {
        @Binding var query: String
        var shown: Bool

        @ViewBuilder func body(content: Content) -> some View {
            if shown {
                content.searchable(
                    text: $query, placement: .navigationBarDrawer(displayMode: .always),
                    prompt: SettingsSearchText.placeholder)
            } else {
                content
            }
        }
    }

    /// A settings list page: its rows in grouped lists, each opening its edit form in a sheet; "+"
    /// in the bar where rows can be added from the phone.
    struct SettingsListScreen: View {
        var page: SettingsPage
        @Environment(Session.self) private var session
        @Environment(SyncService.self) private var sync
        @State private var groups: [(title: String?, items: [ConfigItem])] = []
        @State private var team: [SettingsTeamMember] = []
        /// Settings › Team › Profiles (owners and admins).
        @State private var profiles: [ProfileListRow] = []
        @State private var editingProfile: ProfileSheetTarget?
        /// The team member whose profile is open.
        @State private var editingMember: SettingsTeamMember?
        /// Turning someone off from their row's switch, asked first.
        @State private var turningOff: SettingsTeamMember?
        /// Making someone an owner from their row's role pop-up, asked first (owner, 2026-11-23).
        @State private var promoting: SettingsTeamMember?
        /// Which checklist Checklist Components shows (pool visits, leak or pool inspections).
        @State private var list: ChecklistList = .leak
        @State private var editing: ConfigSheetTarget?
        @State private var notice: String?
        @State private var browser: BrowserPage?
        @State private var loaded = false
        /// Delete from a row's swipe or menu, asked first.
        @State private var removing: ConfigItem?
        @State private var banner: ResultBanner?
        /// The price book's Chemicals group, opened or collapsed by hand (nil: open when the shop
        /// charges for chemicals, collapsed when it doesn't; owner, 2026-10-25).
        @State private var chemicalsOpen: Bool?

        var body: some View {
            let company = session.company
            let services = company?.services ?? .both
            let manager = isManagerRole(company?.role)
            let canAdd = manager && (page == .priceBook || page == .exclusions || page == .skipReasons)
            // Charge for Chemicals (owner, 2026-10-24) sits with the prices it uses, just above the
            // price book's Chemicals group, as on the website: owners and admins of pool shops.
            let charge = page == .priceBook && manager && company.map { offersPool($0.settings) } == true
            List {
                // The segmented control isn't clipped by the list's rounded corners (ListTopSection).
                ListTopSection {
                    VStack(alignment: .leading, spacing: 16) {
                        if let subtitle = settingsSubtitle(page, services: services, list: list) {
                            Text(subtitle).textRole(.body).foregroundStyle(Color.textMuted)
                        }
                        if page == .components && ChecklistList.lists(services).count > 1 {
                            Segmented(
                                selection: $list, options: ChecklistList.lists(services), label: \.label,
                                title: "Checklist")
                        }
                        if let notice { Notice(kind: .success, text: notice) }
                    }
                    .plainListRow()
                }
                if charge, let company, !groups.contains(where: { $0.title == PriceBookText.chemicals }) {
                    ChargeChemicalsSection(company: company)
                }
                if page == .team {
                    teamGroups(manager: manager, owner: company?.role == "owner")
                    if manager { profilesGroup }
                    if manager, let company {
                        whatTechsCanDo(company)
                        completingAJob(company)
                    }
                    Section {
                        ActionRow("Open Team on the Website") { browser = .site(page.webPath) }
                            .surfaceRow().listRowInsets(EdgeInsets())
                    }
                } else if loaded && groups.allSatisfy(\.items.isEmpty) {
                    Section { EmptyState(text: "No items yet.").plainListRow() }
                } else {
                    ForEach(Array(groups.enumerated()), id: \.offset) { _, group in
                        if page == .priceBook && group.title == PriceBookText.chemicals {
                            // First in the price book, as a disclosure (owner, 2026-10-25).
                            ChargeChemicalsSection(
                                company: charge ? company : nil, count: group.items.count,
                                open: Binding(
                                    get: { chemicalsOpen ?? company.map { chargesChemicals($0.settings) } ?? false },
                                    set: { chemicalsOpen = $0 })
                            ) {
                                ForEach(group.items) { item in itemRow(item, manager: manager) }
                            }
                        } else {
                            Section {
                                ForEach(group.items) { item in itemRow(item, manager: manager) }
                            } header: {
                                if let title = group.title { SectionLabel(title) }
                            }
                        }
                    }
                }
            }
            .groupedList()
            .refreshable { await sync.syncNow() }
            .navigationTitle(page.title)
            .navigationBarTitleDisplayMode(.large)
            .toolbar {
                if canAdd {
                    ToolbarItem(placement: .topBarTrailing) {
                        BarIconButton(systemImage: "plus", label: page == .priceBook ? "Add Item" : "Add Reason") {
                            editing = .add
                        }
                    }
                }
            }
            .sheet(item: $editing) { target in
                if page == .priceBook {
                    PriceItemSheet(
                        item: target.item,
                        categories: priceBookCategoryChoices(
                            groups, pool: company.map { offersPool($0.settings) } == true)
                    ) { notice = $0 }
                } else if page == .components && list == .inspection, let item = target.item {
                    InspectionQuestionSheet(item: item) { notice = $0 }
                } else {
                    ConfigItemSheet(page: page, item: target.item, poolChecklist: list == .pool) { notice = $0 }
                }
            }
            .sheet(item: $editingProfile) { target in
                PersonProfileSheet(target: target) { notice = $0 }
            }
            .sheet(item: $editingMember) { member in
                TeamMemberSheet(
                    member: member, profile: profiles.first { $0.userId == member.userId },
                    owner: company?.role == "owner", lastOwner: TeamWrites.lastOwner(member, in: team)
                ) { notice = $0 }
            }
            .confirmationDialog(
                TeamText.turnOffQuestion(turningOff?.name ?? ""),
                isPresented: Binding(get: { turningOff != nil }, set: { if !$0 { turningOff = nil } }),
                titleVisibility: .visible, presenting: turningOff
            ) { member in
                Button(TeamText.turnOff, role: .destructive) { setActive(member, false) }
                Button("Cancel", role: .cancel) {}
            }
            .confirmationDialog(
                TeamText.makeOwnerQuestion(promoting?.name ?? ""),
                isPresented: Binding(get: { promoting != nil }, set: { if !$0 { promoting = nil } }),
                titleVisibility: .visible, presenting: promoting
            ) { member in
                Button(TeamText.makeOwner) { setRole(member, "owner") }
                Button("Cancel", role: .cancel) {}
            }
            .browserSheet($browser)
            .resultBanner($banner)
            .confirmationDialog(
                removeWords.confirm, isPresented: Binding(get: { removing != nil }, set: { if !$0 { removing = nil } }),
                titleVisibility: .visible, presenting: removing
            ) { item in
                Button(removeWords.button, role: .destructive) { remove(item) }
                Button("Cancel", role: .cancel) {}
            }
            .task(id: "\(sync.revision)|\(company?.id ?? "")|\(list.rawValue)") { reload() }
            .onAppear { if !loaded { list = ChecklistList.lists(services).first ?? .leak } }
        }

        /// Settings › Team (owner, 2026-10-20: "Mix the tech profiles with the role/on and off
        /// switch"): one list, the active people A to Z, then those turned off, the most recent
        /// first. Each row is the tech's dot, their name over their role, and the switch (owners
        /// and admins; not for yourself); the row opens their profile.
        @ViewBuilder private func teamGroups(manager: Bool, owner: Bool) -> some View {
            let sections = teamSections(team)
            Section {
                ForEach(sections.active) { teamRow($0, manager: manager, owner: owner) }
            } header: {
                SectionLabel(TeamText.active)
            } footer: {
                if sections.off.isEmpty {
                    Text(TeamText.footer).textRole(.footnote).foregroundStyle(Color.textMuted)
                }
            }
            if !sections.off.isEmpty {
                Section {
                    ForEach(sections.off) { teamRow($0, manager: manager, owner: owner) }
                } header: {
                    SectionLabel(TeamText.off)
                } footer: {
                    Text(TeamText.footer).textRole(.footnote).foregroundStyle(Color.textMuted)
                }
            }
        }

        private func teamRow(_ m: SettingsTeamMember, manager: Bool, owner: Bool) -> some View {
            HStack(spacing: 0) {
                // The row opens their profile. For owners the role under the name is a pop-up
                // (owner, 2026-11-23: "this screen is where the owner can set what role each user
                // is"), drawn above the row's button (its background) so the two never nest; the
                // words let taps through to the button.
                HStack(spacing: CGFloat(Spacing.rowItems)) {
                    TechDot(color: m.color).allowsHitTesting(false)
                    VStack(alignment: .leading, spacing: 2) {
                        Text(m.isMe ? "\(m.name) (you)" : m.name).textRole(.body).foregroundStyle(Color.text)
                            .allowsHitTesting(false)
                        if owner {
                            rolePopUp(m)
                        } else {
                            Text(teamRoleLine(m.role, m.canContact)).textRole(.secondary)
                                .foregroundStyle(Color.textMuted)
                                .allowsHitTesting(false)
                        }
                    }
                    Spacer(minLength: 0).allowsHitTesting(false)
                }
                .padding(.leading, CGFloat(Spacing.rowHorizontal))
                .padding(.vertical, CGFloat(Spacing.rowVertical))
                .frame(maxWidth: .infinity, minHeight: minTarget, alignment: .leading)
                .accessibilityElement(children: owner ? .contain : .ignore)
                .accessibilityHidden(!owner)
                .background {
                    Button {
                        if manager { editingMember = m }
                    } label: {
                        Color.clear.contentShape(Rectangle())
                    }
                    .buttonStyle(.row)
                    .disabled(!manager)
                    .accessibilityLabel(m.isMe ? "\(m.name) (you)" : m.name)
                    .accessibilityValue(teamRoleLine(m.role, m.canContact))
                    .accessibilityHint(manager ? "Opens their profile" : "")
                }
                if manager {
                    Toggle(
                        TeamText.on,
                        isOn: Binding(
                            get: { m.active },
                            set: { on in if on { setActive(m, true) } else { turningOff = m } })
                    )
                    .labelsHidden()
                    .tint(Color.pass)
                    .disabled(m.isMe)
                    .padding(.horizontal, CGFloat(Spacing.rowHorizontal))
                    .accessibilityLabel("\(m.name) on")
                    .accessibilityHint(m.isMe ? TeamText.yourself : "")
                }
            }
            .surfaceRow()
            .listRowInsets(EdgeInsets())
        }

        /// The role as an iOS pop-up button: the role in link blue with the up-and-down chevron,
        /// a menu of Owner, Admin and Tech with a check on the current one. "· No customer
        /// contact" follows it for a tech without Text and Call Customers.
        private func rolePopUp(_ m: SettingsTeamMember) -> some View {
            HStack(spacing: 4) {
                Menu {
                    Picker(TeamText.role, selection: Binding(get: { m.role }, set: { pickRole(m, $0) })) {
                        ForEach(Role.allCases, id: \.self) { Text($0.label).tag($0.rawValue) }
                    }
                    .pickerStyle(.inline)
                } label: {
                    HStack(spacing: 4) {
                        Text(roleLabel(m.role))
                        Image(systemName: "chevron.up.chevron.down")
                            .font(.caption.weight(.semibold))
                            .accessibilityHidden(true)
                    }
                    .textRole(.secondary)
                    .foregroundStyle(Color.link)
                    .frame(minHeight: minTarget)
                    .contentShape(Rectangle())
                }
                .padding(.vertical, -12)
                .accessibilityLabel("\(m.name), \(TeamText.role)")
                .accessibilityValue(roleLabel(m.role))
                if !canContactCustomers(m.role, m.canContact) {
                    Text("· \(noContactNote)").textRole(.secondary).foregroundStyle(Color.textMuted)
                        .allowsHitTesting(false)
                }
            }
        }

        private func pickRole(_ m: SettingsTeamMember, _ role: String) {
            guard role != m.role else { return }
            if TeamWrites.lastOwner(m, in: team) {
                banner = ResultBanner(kind: .error, title: TeamText.lastOwner)
                return
            }
            if role == "owner" {
                promoting = m
                return
            }
            setRole(m, role)
        }

        private func setRole(_ m: SettingsTeamMember, _ role: String) {
            promoting = nil
            guard let company = session.company else { return }
            do {
                try TeamWrites.save(sync, companyId: company.id, membershipId: m.id, role: role, color: nil)
                banner = ResultBanner(kind: .success, title: TeamText.roleChanged(m.name, role))
            } catch {
                banner = ResultBanner(kind: .error, title: userMessage(error))
            }
        }

        private func setActive(_ m: SettingsTeamMember, _ on: Bool) {
            turningOff = nil
            guard let company = session.company else { return }
            do {
                try TeamWrites.setActive(sync, companyId: company.id, membershipId: m.id, on)
                banner = ResultBanner(kind: .success, title: on ? "\(m.name) is on." : "\(m.name) is turned off.")
            } catch {
                banner = ResultBanner(kind: .error, title: userMessage(error))
            }
        }

        /// People without the app (owner, 2026-10-20), and Add Person; team members' profiles open
        /// from their rows above.
        private var profilesGroup: some View {
            Section {
                ForEach(profiles.filter { $0.userId == nil }) { row in
                    Button {
                        editingProfile = .row(row)
                    } label: {
                        ListRow(row.title, detail: row.detail, value: row.value, chevron: true)
                    }
                    .buttonStyle(.row)
                    .surfaceRow()
                    .listRowInsets(EdgeInsets())
                }
                ActionRow(ProfileText.addPerson) { editingProfile = .addPerson }
                    .surfaceRow().listRowInsets(EdgeInsets())
            } header: {
                SectionLabel(TeamText.without)
            } footer: {
                Text(ProfileText.footer).textRole(.footnote).foregroundStyle(Color.textMuted)
            }
        }

        /// What techs can do (owners; an admin reads it): saves when changed, as the rest of Team.
        @ViewBuilder private func whatTechsCanDo(_ company: CompanyContext) -> some View {
            if company.role == "owner" {
                Section {
                    VStack(alignment: .leading, spacing: 8) {
                        Text(TechAccess.techsSee).textRole(.body).foregroundStyle(Color.text)
                            .accessibilityHidden(true)
                        Segmented(
                            selection: access(.everyJob, company), options: [true, false],
                            label: { $0 ? TechAccess.everyJobLabel : TechAccess.ownJobsLabel },
                            title: TechAccess.techsSee)
                    }
                    // In a card like the switches below: the list rounds a bare row's corners off its text.
                    .padding(.horizontal, 16).padding(.vertical, 12)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .surfaceRow().listRowInsets(EdgeInsets())
                } header: {
                    SectionLabel(TechAccess.title)
                }
                Section {
                    SwitchRow(TechAccess.newJobsLabel, isOn: access(.newJobs, company))
                        .surfaceRow().listRowInsets(EdgeInsets())
                    SwitchRow(TechAccess.invoicesLabel, isOn: access(.invoices, company))
                        .surfaceRow().listRowInsets(EdgeInsets())
                } footer: {
                    Text(TechAccess.invoicesFooter).textRole(.footnote).foregroundStyle(Color.textMuted)
                }
            } else {
                Section {
                    Text(TechAccess.summary(company.settings)).textRole(.body).foregroundStyle(Color.text)
                        .plainListRow()
                } header: {
                    SectionLabel(TechAccess.title)
                } footer: {
                    Text(TechAccess.ownerOnly).textRole(.footnote).foregroundStyle(Color.textMuted)
                }
            }
        }

        private func access(_ setting: TechAccess, _ company: CompanyContext) -> Binding<Bool> {
            Binding(
                get: { setting.isOn(company.settings) },
                set: { on in
                    do {
                        try ShopSettingsWrites.saveSettings(
                            sync, companyId: company.id, setting.settings(company.settings, on: on))
                        session.reloadCompanies()
                    } catch {
                        banner = ResultBanner(kind: .error, title: userMessage(error))
                    }
                })
        }

        /// Completing a job (owners and admins, 2026-10-19): what Complete Job waits for.
        private func completingAJob(_ company: CompanyContext) -> some View {
            Section {
                ForEach(CompleteJobSetting.allCases, id: \.self) { setting in
                    SwitchRow(
                        setting.label, detail: setting.hint,
                        isOn: Binding(
                            get: { setting.isOn(company.settings) },
                            set: { on in
                                do {
                                    try ConfigWrites.setCompleteJob(
                                        sync, companyId: company.id, settings: company.settings, setting, on: on)
                                    session.reloadCompanies()
                                } catch {
                                    notice = userMessage(error)
                                }
                            })
                    )
                    .surfaceRow()
                    .listRowInsets(EdgeInsets())
                }
            } header: {
                SectionLabel(CompleteJobSetting.title)
            }
        }

        /// Edit and Delete… (Duplicate, Move Up and Move Down aren't on the phone: order is the
        /// Order field in Edit).
        private func menu(_ item: ConfigItem) -> [SwipeAction] {
            [
                SwipeAction(title: "Edit", systemImage: "pencil", tint: Color.link) { editing = .edit(item) },
                SwipeAction(title: "Delete…", systemImage: "trash", tint: Color.fail, role: .destructive) {
                    removing = item
                },
            ]
        }

        /// The item sheet's question and button for this page.
        private var removeWords: (confirm: String, button: String) {
            switch page {
            case .priceBook: ("Remove this item from the price book?", "Remove Item")
            case .components:
                switch list {
                case .inspection: ("Remove this question from new checklists?", "Remove Component")
                case .pool: ("Remove this component from new visits?", "Remove Component")
                default: ("Remove this component from new checklists?", "Remove Component")
                }
            case .tests: ("Remove this test type?", "Remove Test Type")
            case .severities: ("Remove this severity?", "Remove Severity")
            default: ("Remove this reason?", "Remove")
            }
        }

        /// The sheet's Remove, through the same write.
        /// A row of the list: opens the item's sheet (managers); swipe or touch and hold to delete.
        private func itemRow(_ item: ConfigItem, manager: Bool) -> some View {
            Button {
                if manager { editing = .edit(item) }
            } label: {
                ListRow(title: item.name, detail: item.detail, value: item.value) {
                    if let hex = item.color {
                        Circle().fill(severityColor(hex)).frame(width: 20, height: 20)
                            .accessibilityHidden(true)
                    }
                    if manager { Chevron() }
                }
            }
            .buttonStyle(.row)
            .disabled(!manager)
            .surfaceRow()
            .listRowInsets(EdgeInsets())
            // Swipe left for Delete; touch and hold for Edit and Delete… (gestures
            // spec section 12). Both ask first, as the item's sheet does.
            .swipeActions(edge: .trailing, allowsFullSwipe: false) {
                if manager {
                    Button("Delete", systemImage: "trash") { removing = item }.tint(Color.fail)
                }
            }
            .rowMenu(item.name, manager ? menu(item) : [])
        }

        private func remove(_ item: ConfigItem) {
            removing = nil
            do {
                try ConfigWrites.remove(sync, page: page, id: item.id)
                banner = ResultBanner(kind: .success, title: "Removed \(item.name).")
            } catch {
                banner = ResultBanner(kind: .error, title: userMessage(error))
            }
        }

        private func reload() {
            guard let company = session.company else { return }
            let store = sync.store
            switch page {
            case .priceBook: groups = priceBookGroups(store, companyId: company.id)
            case .components: groups = componentGroups(store, companyId: company.id, list: list)
            case .tests: groups = [(nil, testTypeItems(store, companyId: company.id))]
            case .severities: groups = [(nil, severityItems(store, companyId: company.id))]
            case .exclusions: groups = [(nil, exclusionItems(store, companyId: company.id))]
            case .skipReasons: groups = [(nil, skipReasonItems(store, companyId: company.id))]
            case .team:
                team = teamMembers(store, kv: sync.kv, companyId: company.id, me: session.user?.id)
                profiles = profileRows(personProfiles(store, companyId: company.id), team: team)
            default: groups = []
            }
            loaded = true
        }
    }

    /// Settings › Price Book › Chemicals: the Charge for Chemicals switch, which saves when
    /// flipped through the sync layer, with what on and off mean under it (website
    /// components/charge-chemicals.tsx), and the price book's chemicals. With items it's first in
    /// the price book, its header a disclosure with the item count (owner, 2026-10-25: "move
    /// chemicals to the top and as a dropdown, minimized if charge for chemicals is turned off"):
    /// open when the shop charges for chemicals, collapsed when it doesn't, and either way it
    /// opens and closes when tapped. The switch stays in view; flipping it opens or collapses the
    /// items to match (website components/price-book.tsx).
    struct ChargeChemicalsSection<Rows: View>: View {
        /// Nil: no switch (a shop that doesn't do pools, or a tech).
        var company: CompanyContext?
        /// Nil: a plain header, for the switch alone.
        var count: Int?
        @Binding var open: Bool
        @ViewBuilder var rows: Rows
        @Environment(Session.self) private var session
        @Environment(SyncService.self) private var sync
        @State private var error: String?

        var body: some View {
            let on = company.map { chargesChemicals($0.settings) } ?? false
            Section {
                if let company {
                    SwitchRow(
                        ChargeChemicalsText.label,
                        isOn: Binding(
                            get: { on },
                            set: { next in
                                do {
                                    try ChargeChemicalsWrites.set(sync, company: company, on: next)
                                    session.reloadCompanies()
                                    if count != nil { withAnimation { open = next } }
                                } catch {
                                    self.error = userMessage(error)
                                }
                            })
                    )
                    .surfaceRow()
                    .listRowInsets(EdgeInsets())
                }
                if count != nil && open { rows }
            } header: {
                if let count {
                    Button {
                        withAnimation { open.toggle() }
                    } label: {
                        HStack(spacing: 6) {
                            Text("Chemicals").textRole(.sectionLabel)
                            Text("\(count)").monospacedDigit().textRole(.sectionLabel)
                            Spacer(minLength: 8)
                            Image(systemName: "chevron.right")
                                .font(.footnote.weight(.semibold))
                                .rotationEffect(.degrees(open ? 90 : 0))
                        }
                        .foregroundStyle(Color.textMuted)
                        .frame(minHeight: minTarget)
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("Chemicals, \(count)")
                    .accessibilityValue(open ? "Expanded" : "Collapsed")
                    .accessibilityAddTraits(.isHeader)
                } else {
                    SectionLabel(PriceBookText.chemicals)
                }
            } footer: {
                if company != nil || error != nil {
                    VStack(alignment: .leading, spacing: 4) {
                        if company != nil {
                            Text(on ? ChargeChemicalsText.on : ChargeChemicalsText.off)
                                .textRole(.footnote)
                                .foregroundStyle(Color.textMuted)
                        }
                        if let error { Text(error).textRole(.footnote).foregroundStyle(Color.fail) }
                    }
                }
            }
        }
    }

    extension ChargeChemicalsSection where Rows == EmptyView {
        /// The switch alone, for a pool shop with no chemicals in its price book yet.
        init(company: CompanyContext) {
            self.init(company: company, count: nil, open: .constant(false)) { EmptyView() }
        }
    }

    /// Which profile the profile sheet edits: a row of the Profiles group, or Add Person.
    enum ProfileSheetTarget: Identifiable {
        case row(ProfileListRow)
        case addPerson

        var id: String {
            switch self {
            case .row(let row): row.id
            case .addPerson: "add-person"
            }
        }
    }

    /// A person's profile (owner, 2026-10-20; website settings/team `ProfileFields`): Name, Phone,
    /// Email and Address, the emergency contact's Name and Phone, and Notes; Save (Save Profile
    /// for a new one) and Delete Profile. Written through the sync layer.
    struct PersonProfileSheet: View {
        var target: ProfileSheetTarget
        var done: (String) -> Void
        @Environment(Session.self) private var session
        @Environment(SyncService.self) private var sync
        @Environment(\.dismiss) private var dismiss
        @State private var form = PersonProfileForm()
        @State private var original = PersonProfileForm()
        @State private var error: String?
        @State private var confirmDelete = false
        @State private var loaded = false

        private var row: ProfileListRow? {
            if case .row(let row) = target { return row }
            return nil
        }
        private var profile: PersonProfile? { row?.profile }

        var body: some View {
            FormSheet(title: row?.title ?? ProfileText.addPerson, dirty: form != original) {
                if row == nil {
                    Text(ProfileText.addPersonHint).textRole(.secondary).foregroundStyle(Color.textMuted)
                }
                Grouped {
                    LabeledFieldRow(label: "Name", text: $form.name, labelWidth: 96)
                    LabeledFieldRow(label: "Phone", text: $form.phone, keyboard: .phonePad, labelWidth: 96)
                    LabeledFieldRow(label: "Email", text: $form.email, keyboard: .emailAddress, labelWidth: 96)
                    LabeledFieldRow(label: "Address", text: $form.address, labelWidth: 96)
                }
                Grouped(label: ProfileText.emergency) {
                    LabeledFieldRow(label: "Name", text: $form.emergencyName, labelWidth: 96)
                    LabeledFieldRow(label: "Phone", text: $form.emergencyPhone, keyboard: .phonePad, labelWidth: 96)
                }
                Grouped {
                    LabeledFieldRow(label: "Notes", text: $form.notes, labelWidth: 96, multiline: true)
                }
                if let error { Notice(kind: .error, text: error) }
                Button(profile == nil ? ProfileText.saveNew : ProfileText.save) { save() }
                    .buttonStyle(.primary(fullWidth: true, size: .field))
                if profile != nil {
                    Hairline()
                    Button(ProfileText.delete, role: .destructive) { confirmDelete = true }
                        .buttonStyle(.danger(fullWidth: true, size: .field))
                }
            }
            .confirmationDialog(ProfileText.deleteConfirm, isPresented: $confirmDelete, titleVisibility: .visible) {
                Button(ProfileText.delete, role: .destructive) { delete() }
            }
            .onAppear {
                guard !loaded else { return }
                loaded = true
                form = PersonProfileForm(profile: profile, name: row?.memberName, email: row?.memberEmail)
                original = form
            }
        }

        private func save() {
            if let problem = form.error {
                error = problem
                return
            }
            guard let company = session.company else { return }
            do {
                let said = try ProfileWrites.save(
                    sync, companyId: company.id, id: profile?.id, userId: profile == nil ? row?.userId : nil, form)
                done(said)
                dismiss()
            } catch {
                self.error = userMessage(error)
            }
        }

        private func delete() {
            guard let profile else { return }
            do {
                try ProfileWrites.delete(sync, id: profile.id)
                done("Removed.")
                dismiss()
            } catch {
                self.error = userMessage(error)
            }
        }
    }

    /// A team member's profile (owner, 2026-10-20: "Mix the tech profiles with the role/on and
    /// off switch"): their contact details, emergency contact and notes, then Role (owners
    /// only), Color, and the On switch (not for yourself; turning off asks first). Save writes
    /// the profile and the membership through the sync layer; the switch acts at once, as the
    /// list's does.
    struct TeamMemberSheet: View {
        var member: SettingsTeamMember
        var profile: ProfileListRow?
        var owner: Bool
        /// The shop's only active owner: their role stays Owner.
        var lastOwner = false
        var done: (String) -> Void
        @Environment(Session.self) private var session
        @Environment(SyncService.self) private var sync
        @Environment(\.dismiss) private var dismiss
        @State private var form = PersonProfileForm()
        @State private var original = PersonProfileForm()
        @State private var role = "tech"
        @State private var color = TechColor.blue
        @State private var active = true
        /// Text and Call Customers (owner, 2026-11-23): techs only; the switch saves at once.
        @State private var contact = true
        @State private var confirmOff = false
        @State private var error: String?
        @State private var loaded = false
        @Environment(AppEnvironment.self) private var app
        /// Start My Day From (owner, 2026-10-21): owners and admins set anyone's.
        @State private var start = StartFromForm()
        @State private var startOriginal = StartFromForm()
        @State private var startSaved: MemberStart?

        private var dirty: Bool {
            form != original || role != member.role || color != member.color || start != startOriginal
        }

        var body: some View {
            FormSheet(title: member.name, dirty: dirty) {
                // The tech's photo on reports (2026-11-26): saved at once, online.
                MemberPhotoGroup(
                    label: TechCardText.photo, membershipId: member.id, userId: member.userId, name: member.name,
                    color: color, photoPath: member.photoPath)
                Grouped {
                    LabeledFieldRow(label: "Name", text: $form.name, labelWidth: 96)
                    LabeledFieldRow(label: "Phone", text: $form.phone, keyboard: .phonePad, labelWidth: 96)
                    LabeledFieldRow(label: "Email", text: $form.email, keyboard: .emailAddress, labelWidth: 96)
                    LabeledFieldRow(label: "Address", text: $form.address, labelWidth: 96)
                }
                Grouped(label: ProfileText.emergency) {
                    LabeledFieldRow(label: "Name", text: $form.emergencyName, labelWidth: 96)
                    LabeledFieldRow(label: "Phone", text: $form.emergencyPhone, keyboard: .phonePad, labelWidth: 96)
                }
                Grouped {
                    LabeledFieldRow(label: "Notes", text: $form.notes, labelWidth: 96, multiline: true)
                }
                VStack(alignment: .leading, spacing: 8) {
                    Grouped {
                        ListRow(TeamText.role) {
                            if owner {
                                Menu {
                                    Picker(TeamText.role, selection: $role) {
                                        ForEach(Role.allCases, id: \.self) { Text($0.label).tag($0.rawValue) }
                                    }
                                    .pickerStyle(.inline)
                                } label: {
                                    MenuValue(text: roleLabel(role))
                                }
                                .accessibilityLabel(TeamText.role)
                                .accessibilityValue(roleLabel(role))
                            } else {
                                Text(roleLabel(role)).textRole(.body).foregroundStyle(Color.textMuted)
                            }
                        }
                        ListRow(TeamText.color) {
                            Menu {
                                Picker(TeamText.color, selection: $color) {
                                    ForEach(TechColor.allCases, id: \.self) { c in
                                        Label {
                                            Text(c.label)
                                        } icon: {
                                            c.menuImage
                                        }.tag(c)
                                    }
                                }
                                .pickerStyle(.inline)
                            } label: {
                                HStack(spacing: 8) {
                                    TechDot(color: color)
                                    MenuValue(text: color.label)
                                }
                            }
                            .accessibilityLabel(TeamText.color)
                            .accessibilityValue(color.label)
                        }
                        SwitchRow(
                            TeamText.on, detail: member.isMe ? TeamText.yourself : nil,
                            isOn: Binding(
                                get: { active },
                                set: { on in if on { setActive(true) } else { confirmOff = true } })
                        )
                        .disabled(member.isMe)
                    }
                    if !owner {
                        Text(TeamText.ownerOnly).textRole(.footnote).foregroundStyle(Color.textMuted)
                            .padding(.horizontal, 16)
                    }
                }
                if member.role == "tech" {
                    VStack(alignment: .leading, spacing: 8) {
                        Grouped {
                            SwitchRow(
                                contactSwitchLabel,
                                isOn: Binding(get: { contact }, set: { setContact($0) }))
                        }
                        Text(contactSwitchFooter).textRole(.footnote).foregroundStyle(Color.textMuted)
                            .padding(.horizontal, 16)
                    }
                }
                StartFromSection(form: $start, saved: startSaved, userId: member.userId, others: true)
                if let error { Notice(kind: .error, text: error) }
                Button(ProfileText.save) { save() }
                    .buttonStyle(.primary(fullWidth: true, size: .field))
            }
            .confirmationDialog(
                TeamText.turnOffQuestion(member.name), isPresented: $confirmOff, titleVisibility: .visible
            ) {
                Button(TeamText.turnOff, role: .destructive) { setActive(false) }
                Button("Cancel", role: .cancel) {}
            }
            .onAppear {
                guard !loaded else { return }
                loaded = true
                form = PersonProfileForm(
                    profile: profile?.profile, name: profile?.memberName ?? member.name,
                    email: profile?.memberEmail ?? member.email)
                original = form
                role = member.role
                color = member.color
                active = member.active
                contact = member.canContact
                if let company = session.company {
                    startSaved = memberStart(sync.store, companyId: company.id, userId: member.userId)
                }
                start = StartFromForm(startSaved)
                startOriginal = start
            }
        }

        private func setActive(_ on: Bool) {
            guard let company = session.company else { return }
            do {
                try TeamWrites.setActive(sync, companyId: company.id, membershipId: member.id, on)
                active = on
            } catch {
                self.error = userMessage(error)
            }
        }

        private func setContact(_ on: Bool) {
            guard let company = session.company else { return }
            do {
                try TeamWrites.setContact(sync, companyId: company.id, membershipId: member.id, on)
                contact = on
            } catch {
                self.error = userMessage(error)
            }
        }

        private func save() {
            guard let company = session.company else { return }
            if form != original, let problem = form.error {
                error = problem
                return
            }
            if lastOwner && owner && role != member.role {
                error = TeamText.lastOwner
                return
            }
            do {
                try sync.batch {
                    if form != original {
                        try ProfileWrites.save(
                            sync, companyId: company.id, id: profile?.profile?.id,
                            userId: profile?.profile == nil ? member.userId : nil, form)
                    }
                    try TeamWrites.save(
                        sync, companyId: company.id, membershipId: member.id,
                        role: owner && role != member.role ? role : nil,
                        color: color != member.color ? color : nil)
                    if start != startOriginal {
                        try StartFromWrites.save(
                            sync, companyId: company.id, userId: member.userId, start, locate: app.locate)
                    }
                }
                done("Saved.")
                dismiss()
            } catch {
                self.error = userMessage(error)
            }
        }
    }

    /// Which row a settings sheet edits (nil: a new one).
    enum ConfigSheetTarget: Identifiable {
        case add
        case edit(ConfigItem)

        var id: String {
            switch self {
            case .add: "new"
            case .edit(let item): item.id
            }
        }

        var item: ConfigItem? {
            if case .edit(let item) = self { return item }
            return nil
        }
    }

    /// A price book item's form: name, price, unit, category, order, description, taxable, and
    /// whether it's offered on quotes; Remove Item at the bottom.
    struct PriceItemSheet: View {
        var item: ConfigItem?
        /// The category picker's choices: the shop's categories, then Other (owner, 2026-10-25).
        var categories: [String]
        var done: (String) -> Void
        @Environment(Session.self) private var session
        @Environment(SyncService.self) private var sync
        @Environment(\.dismiss) private var dismiss
        @State private var form = PriceItemForm()
        @State private var original = PriceItemForm()
        @State private var error: String?
        @State private var confirmRemove = false

        var body: some View {
            FormSheet(title: item?.name ?? "Add Item", dirty: form != original) {
                Grouped {
                    LabeledFieldRow(label: "Name", text: $form.name, placeholder: "Required", labelWidth: 120)
                    LabeledFieldRow(
                        label: "Price ($)", text: $form.price, placeholder: "Required", keyboard: .decimalPad,
                        labelWidth: 120)
                    LabeledFieldRow(label: "Unit", text: $form.unit, labelWidth: 120)
                    LabeledFieldRow(label: "Order", text: $form.order, keyboard: .numberPad, labelWidth: 120)
                }
                // A choice of the shop's categories, or Other to write a new one in; left blank,
                // the item is filed under Other (owner, 2026-10-25).
                Grouped {
                    LabeledPickerRow(
                        label: PriceBookText.category, selection: $form.category,
                        options: categories.contains(form.category) ? categories : categories + [form.category],
                        optionLabel: { $0 })
                    if form.category == PriceBookText.other {
                        LabeledFieldRow(
                            label: PriceBookText.newCategory, text: $form.customCategory,
                            placeholder: PriceBookText.newCategoryPlaceholder, labelWidth: 120)
                    }
                }
                Grouped(footer: "Shown on quotes.") {
                    LabeledFieldRow(label: "Description", text: $form.description, labelWidth: 120, multiline: true)
                }
                Grouped {
                    SwitchRow("Taxable", isOn: $form.taxable)
                    if item != nil { SwitchRow("Available on quotes", isOn: $form.active) }
                }
                if let error { Notice(kind: .error, text: error) }
                Button(item == nil ? "Add Item" : "Save Item") { save() }
                    .buttonStyle(.primary(fullWidth: true, size: .field))
                if item != nil {
                    Hairline()
                    Button("Remove Item", role: .destructive) { confirmRemove = true }
                        .buttonStyle(.danger(fullWidth: true, size: .field))
                }
            }
            .confirmationDialog(
                "Remove this item from the price book?", isPresented: $confirmRemove, titleVisibility: .visible
            ) {
                Button("Remove Item", role: .destructive) { remove() }
            }
            .onAppear {
                if let item, original == PriceItemForm() {
                    form = PriceItemForm(item.row, categories: categories)
                    original = form
                }
            }
        }

        private func save() {
            if let problem = form.error {
                error = problem
                return
            }
            guard let company = session.company else { return }
            do {
                try ConfigWrites.savePriceItem(sync, companyId: company.id, id: item?.id, form)
                done("Saved.")
                dismiss()
            } catch {
                self.error = userMessage(error)
            }
        }

        private func remove() {
            guard let item else { return }
            do {
                try ConfigWrites.remove(sync, page: .priceBook, id: item.id)
                done("Removed.")
                dismiss()
            } catch {
                self.error = userMessage(error)
            }
        }
    }

    /// A component's, test type's, severity's or exclusion reason's form: the name, the order,
    /// whether it's offered, and (severities) the summary rule. Fields only the website edits
    /// (methods, test fields, pin colors) stay there.
    struct ConfigItemSheet: View {
        var page: SettingsPage
        var item: ConfigItem?
        var poolChecklist: Bool
        var done: (String) -> Void
        @Environment(Session.self) private var session
        @Environment(SyncService.self) private var sync
        @Environment(\.dismiss) private var dismiss
        @State private var form = ConfigItemForm()
        @State private var original = ConfigItemForm()
        @State private var error: String?
        @State private var confirmRemove = false

        private var words: (add: String, remove: String, confirm: String, active: String, name: String) {
            switch page {
            case .components:
                let what = poolChecklist ? "visits" : "checklists"
                return (
                    "Add Component", "Remove Component", "Remove this component from new \(what)?", "On new \(what)",
                    "Name"
                )
            case .tests:
                return (
                    "Add Test Type", "Remove Test Type", "Remove this test type?", "Techs can record this test", "Name"
                )
            case .severities:
                return ("Add Severity", "Remove Severity", "Remove this severity?", "Techs can pick this", "Name")
            default: return ("Add Reason", "Remove", "Remove this reason?", "Offered", "Reason")
            }
        }

        var body: some View {
            FormSheet(title: item?.name ?? words.add, dirty: form != original) {
                Grouped {
                    LabeledFieldRow(label: words.name, text: $form.name)
                    LabeledFieldRow(label: "Order", text: $form.order, keyboard: .numberPad)
                }
                Grouped(
                    footer: page == .exclusions || page == .skipReasons
                        ? nil : "Other fields are on the website, in Settings › \(page.title)."
                ) {
                    if page == .severities { SwitchRow("Must appear in the report summary", isOn: $form.mustMention) }
                    if item != nil || page == .exclusions || page == .skipReasons {
                        SwitchRow(words.active, isOn: $form.active)
                    }
                }
                if let error { Notice(kind: .error, text: error) }
                Button(item == nil ? words.add : "Save") { save() }
                    .buttonStyle(.primary(fullWidth: true, size: .field))
                if item != nil {
                    Hairline()
                    Button(words.remove, role: .destructive) { confirmRemove = true }
                        .buttonStyle(.danger(fullWidth: true, size: .field))
                }
            }
            .confirmationDialog(words.confirm, isPresented: $confirmRemove, titleVisibility: .visible) {
                Button(words.remove, role: .destructive) { remove() }
            }
            .onAppear {
                if let item, original == ConfigItemForm() {
                    form = ConfigItemForm(item)
                    original = form
                }
            }
        }

        private func save() {
            if let problem = form.error {
                error = problem
                return
            }
            guard let company = session.company else { return }
            do {
                try ConfigWrites.saveItem(sync, companyId: company.id, page: page, id: item?.id, form)
                done("Saved.")
                dismiss()
            } catch {
                self.error = userMessage(error)
            }
        }

        private func remove() {
            guard let item else { return }
            do {
                try ConfigWrites.remove(sync, page: page, id: item.id)
                done("Removed.")
                dismiss()
            } catch {
                self.error = userMessage(error)
            }
        }
    }

    /// A pool inspection question's form (2026-10-20; website settings/components
    /// `InspectionFields`): the question, its group, choices, banner, order, and whether new
    /// checklists get it; its section and answer kind are set on the website.
    struct InspectionQuestionSheet: View {
        var item: ConfigItem
        var done: (String) -> Void
        @Environment(Session.self) private var session
        @Environment(SyncService.self) private var sync
        @Environment(\.dismiss) private var dismiss
        @State private var form = InspectionQuestionForm()
        @State private var original = InspectionQuestionForm()
        @State private var error: String?
        @State private var confirmRemove = false

        var body: some View {
            FormSheet(title: item.name, dirty: form != original) {
                Grouped {
                    LabeledFieldRow(label: "Question", text: $form.name, labelWidth: 120, multiline: true)
                    ListRow("Section", value: form.section.label)
                    LabeledFieldRow(label: "Group", text: $form.group, labelWidth: 120)
                    ListRow("Answer", value: form.answerLabel)
                    LabeledFieldRow(label: "Order", text: $form.order, keyboard: .numberPad, labelWidth: 120)
                }
                if form.asksOptions {
                    Grouped(
                        footer:
                            "One per line. Add (needs attention), (leaking), or (not applicable) after a choice that means that, and (folds the group) to a first question’s No to fold its group away."
                    ) {
                        LabeledFieldRow(label: "Choices", text: $form.options, labelWidth: 120, multiline: true)
                    }
                }
                Grouped(footer: "Shown above the question and on the report.") {
                    LabeledFieldRow(label: "Banner", text: $form.notice, labelWidth: 120, multiline: true)
                }
                Grouped(footer: "Section and answer are changed on the website, in Settings › Checklist Components.") {
                    SwitchRow("On new checklists", isOn: $form.active)
                }
                if let error { Notice(kind: .error, text: error) }
                Button("Save") { save() }
                    .buttonStyle(.primary(fullWidth: true, size: .field))
                Hairline()
                Button("Remove Component", role: .destructive) { confirmRemove = true }
                    .buttonStyle(.danger(fullWidth: true, size: .field))
            }
            .confirmationDialog(
                "Remove this question from new checklists?", isPresented: $confirmRemove, titleVisibility: .visible
            ) {
                Button("Remove Component", role: .destructive) { remove() }
            }
            .onAppear {
                if original == InspectionQuestionForm() {
                    form = InspectionQuestionForm(item.row)
                    original = form
                }
            }
        }

        private func save() {
            if let problem = form.error {
                error = problem
                return
            }
            guard let company = session.company else { return }
            do {
                try ConfigWrites.saveInspectionQuestion(sync, companyId: company.id, id: item.id, form)
                done("Saved.")
                dismiss()
            } catch {
                self.error = userMessage(error)
            }
        }

        private func remove() {
            do {
                try ConfigWrites.remove(sync, page: .components, id: item.id)
                done("Removed.")
                dismiss()
            } catch {
                self.error = userMessage(error)
            }
        }
    }
#endif
