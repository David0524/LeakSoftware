#if os(iOS)
    import Supabase
    import SundeckCore
    import SundeckSync
    import SwiftUI

    /// Where the More tab goes.
    enum MoreRoute: Hashable {
        case customers
        /// Customers on one Show choice (the dashboard's customer trackers).
        case customersFiltered(String)
        case customer(String)
        case invoices
        /// Every quote in the shop (standalone quotes, 2026-11-24).
        case quotes
        /// Chemical; a visit or a customer's pool opens it for that pool (Submit and its log).
        case chemicals(ChemicalTarget?)
        case settings
        case settingsPage(SettingsPage)
        case sync
        case myPhone
        /// My Profile: where your day starts (owner, 2026-10-21).
        case myProfile
        case notifications
        case dashboard
        /// Customer Feedback: thumbs customers gave, complaints to close (owner's competitor
        /// notes, 2026-11-16; FeedbackScreen.swift).
        case feedback
        /// One complaint.
        case complaint(FeedbackRow)
        /// What happened in the shop (owner, 2026-10-20; ActivityScreen.swift).
        case activity
        /// Jobs on one filter (the dashboard's status rows).
        case jobs(JobFilter)
        /// Invoices on one filter (the dashboard's Owed to you).
        case invoicesFiltered(InvoiceFilter)
        /// A month's Monthly Billing ("2026-10-01"; owner, 2026-11-15), optionally with a
        /// customer's draft open.
        case billingMonth(String, open: String? = nil)
    }

    /// The screens the More tab pushes.
    struct MoreDestination: View {
        var route: MoreRoute
        var showReauth: () -> Void

        var body: some View {
            switch route {
            case .customers: CustomersScreen()
            case .customersFiltered(let show): CustomersScreen(show: show)
            case .customer(let id): CustomerScreen(customerId: id)
            case .invoices: InvoicesScreen()
            case .quotes: QuotesScreen()
            case .chemicals(let target): ChemicalsScreen(target: target)
            case .settings: ShopSettingsScreen()
            case .settingsPage(.company): CompanySettingsScreen()
            case .settingsPage(.scheduling): SchedulingSettingsScreen()
            case .settingsPage(.reports): ReportTemplatesScreen()
            case .settingsPage(.phone): PhoneSettingsScreen()
            case .settingsPage(let page): SettingsListScreen(page: page)
            case .sync: SettingsView(showReauth: showReauth)
            case .myPhone: MyPhoneScreen()
            case .myProfile: MyProfileScreen()
            case .notifications: NotificationsScreen()
            case .dashboard: DashboardScreen()
            case .feedback: FeedbackScreen()
            case .complaint(let row): ComplaintScreen(row: row)
            case .activity: ActivityScreen()
            case .jobs(let filter): JobsView(filter: filter)
            case .invoicesFiltered(let filter): InvoicesScreen(filter: filter)
            case .billingMonth(let month, let open): MonthBillingScreen(month: month, open: open)
            }
        }
    }

    /// The person's profile on the server (not a synced row): their mobile number for calls from
    /// the company number, and whether two-step sign-in is on.
    struct MyProfile: Decodable, Equatable {
        var phone: String?
        var twoStep: Bool?

        enum CodingKeys: String, CodingKey {
            case phone
            case twoStep = "two_step"
        }
    }

    /// `referral_summary`'s reply (owners only; not a synced row). Only the code is shown in the app.
    struct ReferralSummary: Decodable {
        var code: String?
    }

    /// Refer a Pool Company (owner, 2026-11-23: "in a color that differs from all of the other
    /// buttons there"): a row on the brand's orange tint with an orange icon, that opens the share
    /// sheet with the shop's referral link. No money words (App Store rules 3.1.1 and 3.1.3(f);
    /// SundeckCore Refer.swift).
    struct ReferRow: View {
        var message: String

        var body: some View {
            ShareLink(item: message) {
                HStack(spacing: 12) {
                    Image(systemName: "person.2.fill")
                        .font(.system(size: 15, weight: .semibold))
                        .foregroundStyle(Color.paper)
                        .frame(width: 36, height: 36)
                        .background(Circle().fill(Color.safetyDeep))
                    VStack(alignment: .leading, spacing: 2) {
                        Text(ReferCopy.title).font(.role(.bodyMedium)).foregroundStyle(Color.text)
                        Text(ReferCopy.subtitle).textRole(.secondary).foregroundStyle(Color.textMuted)
                    }
                    Spacer(minLength: 8)
                    Image(systemName: "square.and.arrow.up")
                        .font(.body.weight(.semibold))
                        .foregroundStyle(Color.safetyDeep)
                }
                .padding(.horizontal, 16)
                .padding(.vertical, 12)
                .frame(maxWidth: .infinity, minHeight: 64, alignment: .leading)
                .contentShape(Rectangle())
            }
            .buttonStyle(.row)
            .accessibilityLabel("\(ReferCopy.title). \(ReferCopy.subtitle)")
            .accessibilityHint(ReferCopy.hint)
        }
    }

    /// More (spec 5.8; website app/(office)/more): the sections that don't fit in the tab bar, the
    /// person's account, this phone, sync, help, and signing out.
    struct MoreScreen: View {
        var showReauth: () -> Void
        /// The shop's referral code without asking the server (the screenshot tests).
        var referralPreview: String? = nil
        @Environment(Session.self) private var session
        @Environment(SyncService.self) private var sync
        @Environment(AppEnvironment.self) private var app
        @Environment(\.openURL) private var openURL
        @Environment(ActivityBadge.self) private var activity: ActivityBadge?
        @State private var profile: MyProfile?
        /// Notifications' value: On, Some or Off (the phone's copy until the server answers).
        @State private var notifications: String?
        @State private var browser: BrowserPage?
        @State private var directions = DirectionsChoice.automatic
        @State private var confirmSignOut = false
        @State private var requesting = false
        /// The shop's referral code (owners only; nil until the server gives one, offline, or on
        /// an error, and then there's no Refer a Pool Company row).
        @State private var referralCode: String?

        var body: some View {
            let company = session.company
            List {
                Section {
                    PageHeader(subtitle: displayName).plainListRow()
                }
                Section {
                    ForEach(
                        moreLinks(
                            role: company?.role, services: company?.services ?? .both, settings: company?.settings),
                        id: \.self
                    ) { link in
                        NavigationLink(value: route(link)) {
                            // Activity: what it covers, and the dot when there's something new.
                            ListRow(title: link.title, detail: link == .activity ? ActivityText.detail : nil) {
                                if link == .activity, activity?.unread == true { ActivityDot() }
                            }
                        }
                        .surfaceRow()
                        .listRowInsets(EdgeInsets(top: 0, leading: 0, bottom: 0, trailing: 16))
                    }
                }
                // Refer a Pool Company, in the brand's orange so it stands apart (owner, 2026-11-23).
                if let message = referMessage(role: company?.role) {
                    Section {
                        ReferRow(message: message)
                            .listRowBackground(Color.safetyTint)
                            .listRowInsets(EdgeInsets())
                    }
                }
                account
                Section {
                    AppearanceRow().surfaceRow().listRowInsets(EdgeInsets())
                    ListRow("Directions open in") {
                        CompactSelect(
                            title: "Directions open in", selection: $directions, options: DirectionsChoice.allCases,
                            optionLabel: \.label)
                    }
                    .surfaceRow()
                    .listRowInsets(EdgeInsets())
                } header: {
                    SectionLabel("On this device")
                }
                Section {
                    NavigationLink(value: MoreRoute.sync) {
                        ListRow(title: "Sync", detail: syncRowDetail(sync.status)) {
                            if sync.status.problems > 0 {
                                Circle().fill(Color.fail).frame(width: 10, height: 10)
                                    .accessibilityLabel("Changes could not be saved")
                            }
                        }
                    }
                    .surfaceRow()
                    .listRowInsets(EdgeInsets(top: 0, leading: 0, bottom: 0, trailing: 16))
                } header: {
                    SectionLabel("Sync")
                }
                help
                Section {
                    ActionRow("Sign Out", role: .destructive) {
                        if signOutWarning(sync.status) != nil {
                            confirmSignOut = true
                        } else {
                            Task { await session.signOut() }
                        }
                    }
                    .surfaceRow()
                    .listRowInsets(EdgeInsets())
                }
                Section {
                    DeleteAccountCard().plainListRow()
                }
            }
            .groupedList()
            .rootTitleScroll()
            .rootTitle("More", trailingButtons: 0)
            .browserSheet($browser)
            .sheet(isPresented: $requesting) { FeatureRequestSheet() }
            .confirmationDialog("Sign out?", isPresented: $confirmSignOut, titleVisibility: .visible) {
                Button("Sign Out", role: .destructive) { Task { await session.signOut() } }
            } message: {
                Text(signOutWarning(sync.status) ?? "")
            }
            .onAppear {
                directions = sync.kv.directionsChoice
                notifications = NotificationPrefsForm.summary(NotificationPrefsForm.cached(sync.kv))
            }
            .onChange(of: directions) { _, choice in sync.kv.directionsChoice = choice }
            .task { await loadProfile() }
            .task(id: company.map { "\($0.id):\($0.role)" }) { await loadReferral() }
        }

        /// The share message for Refer a Pool Company, or nil when the row doesn't show.
        private func referMessage(role: String?) -> String? {
            guard showsReferRow(role, referralCode) else { return nil }
            let link = referralLink(AppConfig.webURL.absoluteString, referralCode)
            return link.isEmpty ? nil : referShareMessage(link)
        }

        /// `referral_summary`'s code, owners only (the server refuses anyone else). Never blocks More:
        /// offline or on an error the row just isn't there.
        private func loadReferral() async {
            referralCode = nil
            guard let company = session.company, company.role == "owner" else { return }
            if let referralPreview {
                referralCode = referralPreview
                return
            }
            guard
                let response = try? await app.client.rpc("referral_summary", params: ["target_company": company.id])
                    .execute(),
                let summary = try? JSONDecoder().decode(ReferralSummary.self, from: response.data)
            else { return }
            referralCode = summary.code
        }

        private var displayName: String {
            let me = sync.kv.team.first { $0.id == session.user?.id }
            if let name = me?.fullName, !name.trimmingCharacters(in: .whitespaces).isEmpty { return name }
            return session.user?.email ?? ""
        }

        private func route(_ link: MoreLink) -> MoreRoute {
            switch link {
            case .dashboard: .dashboard
            case .customers: .customers
            case .invoices: .invoices
            case .quotes: .quotes
            case .activity: .activity
            case .chemicals: .chemicals(nil)
            case .settings: .settings
            }
        }

        /// My Profile's value: where your day starts.
        private var startValue: String {
            guard let company = session.company, let id = session.user?.id else { return StartFromCopy.shop }
            return memberStart(sync.store, companyId: company.id, userId: id)?.startFrom == "home"
                ? StartFromCopy.home : StartFromCopy.shop
        }

        @ViewBuilder private var account: some View {
            Section {
                NavigationLink(value: MoreRoute.myProfile) {
                    ListRow("My Profile", detail: StartFromCopy.field, value: startValue)
                }
                .surfaceRow()
                .listRowInsets(EdgeInsets(top: 0, leading: 0, bottom: 0, trailing: 16))
                NavigationLink(value: MoreRoute.notifications) {
                    ListRow(
                        NotificationPrefsForm.title, detail: NotificationPrefsForm.rowDetail,
                        value: notifications)
                }
                .surfaceRow()
                .listRowInsets(EdgeInsets(top: 0, leading: 0, bottom: 0, trailing: 16))
                // Turning two-step on needs the website's server (it confirms with an admin key).
                Button {
                    browser = .site("more/two-step")
                } label: {
                    ListRow(
                        "Two-Step Sign-In", detail: "A code from your phone after your password",
                        value: profile?.twoStep.map { $0 ? "On" : "Off" }, chevron: true)
                }
                .buttonStyle(.row)
                .surfaceRow()
                .listRowInsets(EdgeInsets())
                NavigationLink(value: MoreRoute.myPhone) {
                    ListRow(
                        "My Mobile Number",
                        value: profile.map { p in p.phone.map { formatPhone(toE164($0) ?? $0) } ?? "Not set" })
                }
                .surfaceRow()
                .listRowInsets(EdgeInsets(top: 0, leading: 0, bottom: 0, trailing: 16))
                if session.companies.count > 1 {
                    LabeledPickerRow(
                        label: "Company",
                        selection: Binding(get: { session.company?.id ?? "" }, set: { session.setActiveCompany($0) }),
                        options: session.companies.map(\.id),
                        optionLabel: { id in session.companies.first { $0.id == id }?.name ?? "" }
                    )
                    .surfaceRow()
                    .listRowInsets(EdgeInsets())
                } else {
                    ListRow("Company", value: session.company?.name).surfaceRow().listRowInsets(EdgeInsets())
                }
            } header: {
                SectionLabel("Your account")
            }
        }

        private var help: some View {
            Section {
                helpRow("Contact Us", detail: HelpMail.contactEmail) { openURL(HelpMail.contactURL) }
                helpRow("Call Us", detail: HelpMail.contactPhone) { openURL(HelpMail.phoneURL) }
                helpRow("Privacy Policy") { browser = .site("in-app/privacy") }
                helpRow("Terms of Service") { browser = .site("in-app/terms") }
                helpRow("System Status") { browser = .site("in-app/status") }
                ActionRow(FeatureRequestForm.title) { requesting = true }
                    .surfaceRow()
                    .listRowInsets(EdgeInsets())
                ListRow(
                    versionText(
                        Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String,
                        Bundle.main.object(forInfoDictionaryKey: "CFBundleVersion") as? String)
                )
                .foregroundStyle(Color.textMuted)
                .surfaceRow()
                .listRowInsets(EdgeInsets())
            } header: {
                SectionLabel("Help")
            }
        }

        private func helpRow(_ title: String, detail: String? = nil, action: @escaping () -> Void) -> some View {
            Button(action: action) { ListRow(title, detail: detail, chevron: true) }
                .buttonStyle(.row)
                .surfaceRow()
                .listRowInsets(EdgeInsets())
        }

        private func loadProfile() async {
            guard let id = session.user?.id,
                let rows: [MyProfile] = try? await app.client.from("profile").select("phone, two_step")
                    .eq("id", value: id).execute().value
            else { return }
            profile = rows.first
            let prefs = NotificationPrefsForm(kv: sync.kv)
            await prefs.load(app.api)
            if prefs.loaded { notifications = prefs.summary }
        }
    }

    /// Delete My Account (App Store rule 5.1.1(v)): folded away, confirmed by typing DELETE.
    struct DeleteAccountCard: View {
        @Environment(Session.self) private var session
        @Environment(AppEnvironment.self) private var app
        @State private var open = false
        @State private var confirm = ""
        @State private var deleting = false
        @State private var result: (text: String, error: Bool)?

        var body: some View {
            VStack(alignment: .leading, spacing: 12) {
                Button {
                    withAnimation { open.toggle() }
                } label: {
                    HStack {
                        Text("Delete My Account").font(.role(.bodyMedium)).foregroundStyle(Color.fail)
                        Spacer()
                        Image(systemName: "chevron.right")
                            .font(.footnote.weight(.semibold))
                            .foregroundStyle(Color.fail)
                            .rotationEffect(.degrees(open ? 90 : 0))
                    }
                    .frame(minHeight: 48)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityAddTraits(open ? [.isSelected] : [])
                if open {
                    Text(
                        "Removes your sign-in. The jobs, reports, and invoices you worked on stay with the shop. If you’re the shop’s only owner, we’ll delete the shop’s data too, within 30 days."
                    )
                    .textRole(.secondary)
                    .foregroundStyle(Color.textMuted)
                    OutlinedField(label: "Type DELETE to confirm", text: $confirm)
                        .textInputAutocapitalization(.characters)
                        .autocorrectionDisabled()
                        .fieldsInCard()
                    if let result { Notice(kind: result.error ? .error : .success, text: result.text) }
                    Button {
                        Task { await delete() }
                    } label: {
                        BusyButtonLabel("Delete My Account", busy: deleting, busyTitle: "Deleting…")
                    }
                    .buttonStyle(.danger)
                    .disabled(deleting)
                    .padding(.bottom, 10)
                }
            }
            .card(EdgeInsets(top: 6, leading: 16, bottom: 6, trailing: 16))
        }

        private func delete() async {
            guard confirm.trimmingCharacters(in: .whitespaces) == "DELETE" else {
                result = ("Type DELETE to confirm.", true)
                return
            }
            guard !deleting else { return }
            deleting = true
            defer { deleting = false }
            do {
                let reply = try await app.api.post("api/account/delete")
                if reply["status"]?.string == "deleted" {
                    await session.signOut()
                } else {
                    result = (reply["message"]?.string ?? "We’ll email you when it’s done.", false)
                }
            } catch {
                result = (userMessage(error), true)
            }
        }
    }

    /// My Profile (owner, 2026-10-21; the website's More › My Profile): where your day starts,
    /// The Shop or Home, saved through the sync layer to your own member_start row.
    struct MyProfileScreen: View {
        @Environment(Session.self) private var session
        @Environment(SyncService.self) private var sync
        @Environment(AppEnvironment.self) private var app
        @State private var form = StartFromForm()
        @State private var original = StartFromForm()
        @State private var saved: MemberStart?
        @State private var loaded = false
        @State private var result: (text: String, error: Bool)?

        var body: some View {
            ScreenScroll {
                // Your Photo (2026-11-26): customers see it on reports when the shop shows the tech.
                let _ = sync.revision
                if let company = session.company, let me = session.user?.id,
                    let membership = myMembership(sync.store, companyId: company.id, userId: me)
                {
                    MemberPhotoGroup(
                        label: TechCardText.myPhoto, footer: TechCardText.myPhotoFooter, membershipId: membership.id,
                        userId: me, name: sync.kv.team.first { $0.id == me }?.displayName ?? "",
                        color: techColor(membership["color"]), photoPath: membership["photo_path"]?.string)
                }
                StartFromSection(form: $form, saved: saved, userId: session.user?.id ?? "")
                if let result { Notice(kind: result.error ? .error : .success, text: result.text) }
                Button(ProfileText.save) { save() }
                    .buttonStyle(.primary(fullWidth: true, size: .field))
                    .disabled(form == original)
            }
            .navigationTitle("My Profile")
            .navigationBarTitleDisplayMode(.large)
            .onAppear { if !loaded { load() } }
            .onChange(of: sync.revision) { _, _ in
                // The lookup's answer comes down with a sync: show it, keeping unsaved edits.
                if form == original { load() } else { saved = current() }
            }
        }

        private func current() -> MemberStart? {
            guard let company = session.company, let id = session.user?.id else { return nil }
            return memberStart(sync.store, companyId: company.id, userId: id)
        }

        private func load() {
            loaded = true
            saved = current()
            form = StartFromForm(saved)
            original = form
        }

        private func save() {
            guard let company = session.company, let id = session.user?.id else { return }
            do {
                try StartFromWrites.save(sync, companyId: company.id, userId: id, form, locate: app.locate)
                load()
                result = ("Saved.", false)
            } catch {
                result = (userMessage(error), true)
            }
        }
    }

    /// My Mobile Number: calls placed from the company number ring it first. Saved to the
    /// person's profile on the server.
    struct MyPhoneScreen: View {
        @Environment(Session.self) private var session
        @Environment(AppEnvironment.self) private var app
        @State private var phone = ""
        /// The number as loaded or last saved: Back asks when what's typed differs.
        @State private var savedPhone = ""
        @State private var saving = false
        @State private var result: (text: String, error: Bool)?

        var body: some View {
            ScreenScroll {
                Grouped(footer: "Calls you place from Messages ring here first.") {
                    LabeledFieldRow(label: "Mobile", text: $phone, keyboard: .phonePad, contentType: .telephoneNumber)
                }
                if let result { Notice(kind: result.error ? .error : .success, text: result.text) }
                Button {
                    Task { await save() }
                } label: {
                    BusyButtonLabel("Save Number", busy: saving, busyTitle: "Saving…")
                }
                .buttonStyle(.primary(fullWidth: true, size: .field))
                .disabled(saving)
            }
            .navigationTitle("My Mobile Number")
            .navigationBarTitleDisplayMode(.large)
            .discardOnBack(dirty: textChanged(phone, from: savedPhone))
            .task {
                guard let id = session.user?.id,
                    let rows: [MyProfile] = try? await app.client.from("profile").select("phone, two_step")
                        .eq("id", value: id).execute().value,
                    let saved = rows.first?.phone, phone.isEmpty
                else { return }
                phone = formatPhone(toE164(saved) ?? saved)
                savedPhone = phone
            }
        }

        private func save() async {
            guard let e164 = toE164(phone) else {
                result = ("Enter a US mobile number.", true)
                return
            }
            guard let id = session.user?.id, !saving else { return }
            saving = true
            defer { saving = false }
            do {
                try await app.client.from("profile").update(["phone": e164]).eq("id", value: id).execute()
                phone = formatPhone(e164)
                savedPhone = phone
                result = ("Saved. Calls you place from Messages ring this number first.", false)
            } catch {
                result = ("Couldn’t save. Try again when you’re online.", true)
            }
        }
    }
#endif
