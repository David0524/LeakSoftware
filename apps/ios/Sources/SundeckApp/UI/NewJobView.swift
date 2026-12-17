#if os(iOS)
    import SundeckCore
    import SundeckSync
    import SwiftUI

    /// The pushed New Job (spec 5.5, decision 3), made for the signed-in person's company.
    struct NewJobRoute: View {
        var back: String
        @Environment(Session.self) private var session
        @Environment(\.replaceRoute) private var replaceRoute
        @State private var form: NewJobForm?

        var body: some View {
            // A ZStack with a clear layer, not a Group: an empty Group never appears, so its
            // onAppear never ran and New Job opened blank (owner, 2026-10-19: "The plus
            // button does not work on iOS app").
            ZStack {
                Color.clear
                if let form {
                    NewJobView(
                        form: form, back: back, onCreated: { replaceRoute(.job($0)) },
                        onPlanStarted: { replaceRoute(.more(.customer($0))) })
                } else {
                    SkeletonCard(label: "Loading New Job").padding(16).frame(maxHeight: .infinity, alignment: .top)
                }
            }
            .onAppear {
                if form == nil, let company = session.company, let user = session.user {
                    form = NewJobForm(sync: session.sync, company: company, userId: user.id)
                }
            }
        }
    }

    /// New Job as the website's form (apps/web/src/components/new-job-form.tsx): Customer, Pool,
    /// Visit, and From the Customer (or Notes) as cards of outlined fields, then Create Job. Saves
    /// everything in one transaction, offline. Leaving with entries asks first. Owners and admins
    /// of pool shops can instead start a plan that repeats (Start Plan), which needs a
    /// connection: the server makes its visits, then the customer's page opens.
    struct NewJobView: View {
        @Bindable var form: NewJobForm
        var back = "Jobs"
        var onCreated: (String) -> Void
        /// After Start Plan, with the customer's id.
        var onPlanStarted: (String) -> Void = { _ in }

        @Environment(\.dismiss) private var dismiss
        @Environment(SyncService.self) private var sync
        @Environment(AppEnvironment.self) private var app
        @State private var saveProblem: String?
        @State private var saved = 0
        @State private var created = false
        @State private var suggestions: (list: [Suggestion], note: String?)?
        @State private var starting = false
        @State private var planProblem: String?
        /// Address suggestions under the street field (owner, 2026-10-20).
        @State private var suggester = AddressSuggester()
        @State private var streetFocused = false
        /// The customer's and pool's text and the notes, kept until saved or discarded (owner, 2026-10-27).
        @State private var draft = DraftHandle()
        /// More Details is open (owner, 2026-10-29: "New Job in 20 seconds").
        @State private var moreOpen = false

        private var offline: Bool { sync.status.phase == .offline }

        var body: some View {
            ScreenScroll(spacing: 16) {
                PageHeader(subtitle: form.subtitle)
                if form.canMakeJobs {
                    DraftNote(draft: draft)
                    customerCard
                    if form.newPool { poolCard }
                    visitCard
                    calledCard
                    moreDetails
                    if !form.errors.isEmpty || !form.planErrors.isEmpty || form.feeError != nil {
                        Notice(kind: .error, text: "Fix the highlighted fields.")
                    }
                    if form.isPlan {
                        if let planProblem {
                            Notice(kind: .error, text: planProblem)
                        } else if offline {
                            Notice(kind: .warning, text: NewJobForm.offlinePlanNotice)
                        }
                        Button(action: startPlan) {
                            BusyButtonLabel(form.saveTitle, busy: starting, busyTitle: "Starting…")
                        }
                        .buttonStyle(.primary)
                        .disabled(starting || offline)
                    } else {
                        Button(form.saveTitle, action: save).buttonStyle(.primary)
                    }
                } else {
                    // Owners can stop techs making jobs (owner setting, 2026-10-18).
                    Notice(kind: .info, text: NewJobForm.notAllowedMessage)
                }
            }
            .scrollDismissesKeyboard(.interactively)
            .onChange(of: form.jobType) { form.jobTypeChanged() }
            .onChange(of: form.moreDetailsHasError) { _, error in if error { moreOpen = true } }
            .navigationTitle("New Job")
            .navigationBarTitleDisplayMode(.large)
            // Back with something typed asks "Discard changes?" (owner, 2026-10-20: everywhere).
            .discardOnBack(dirty: form.isDirty && saved == 0, back: back, draft: draft)
            .keepsDraft(
                draft, form: "new-job",
                fields: [
                    "customerName": form.input.customerName, "customerPhone": form.input.customerPhone,
                    "customerEmail": form.input.customerEmail, "addressLine1": form.input.addressLine1,
                    "city": form.input.city, "state": form.input.state, "postalCode": form.input.postalCode,
                    "otherEmails": form.otherEmails, "accessNotes": form.accessNotes, "notes": form.notes,
                ], ready: form.canMakeJobs
            ) { changes in
                if let value = changes["customerName"] { form.input.customerName = value }
                if let value = changes["customerPhone"] { form.input.customerPhone = value }
                if let value = changes["customerEmail"] { form.input.customerEmail = value }
                if let value = changes["addressLine1"] { form.input.addressLine1 = value }
                if let value = changes["city"] { form.input.city = value }
                if let value = changes["state"] { form.input.state = value }
                if let value = changes["postalCode"] { form.input.postalCode = value }
                if let value = changes["otherEmails"] { form.otherEmails = value }
                if let value = changes["accessNotes"] { form.accessNotes = value }
                if let value = changes["notes"] { form.notes = value }
                // Restored text under More Details opens it, so nothing typed is hidden.
                if ["otherEmails", "accessNotes", "notes"].contains(where: { changes[$0] != nil }) { moreOpen = true }
            }
            .sensoryFeedback(.success, trigger: saved)
            .alert(
                "Couldn’t Save the Job",
                isPresented: Binding(get: { saveProblem != nil }, set: { if !$0 { saveProblem = nil } })
            ) {
                Button("OK", role: .cancel) {}
            } message: {
                Text(saveProblem ?? "")
            }
            .sheet(
                isPresented: Binding(get: { suggestions != nil }, set: { if !$0 { suggestions = nil } })
            ) {
                suggestionsSheet
            }
        }

        // MARK: - Cards

        private var customerCard: some View {
            FormCard("Customer") {
                if !form.customers.isEmpty {
                    VStack(alignment: .leading, spacing: 4) {
                        FieldLabel("Who is it for?")
                        Segmented(
                            selection: $form.mode, options: NewJobForm.Mode.allCases, label: \.label,
                            title: "Who is it for?")
                    }
                }
                if form.mode == .existing {
                    VStack(alignment: .leading, spacing: 4) {
                        SelectField(
                            label: "Customer",
                            selection: Binding(get: { form.customerId }, set: { form.selectCustomer($0) }),
                            options: [nil] + form.customers.map { Optional($0.id) },
                            optionLabel: { id in
                                id.flatMap { id in form.customers.first { $0.id == id } }.map(form.customerLabel)
                                    ?? "Choose…"
                            })
                        if let error = form.errors["customer"] { FieldHint(text: error, error: true) }
                    }
                    if form.selectedCustomer != nil {
                        SelectField(
                            label: "Pool", selection: $form.propertyId,
                            options: form.customerProperties.map { Optional($0.id) } + [nil],
                            optionLabel: { id in
                                id.flatMap { id in form.properties.first { $0.id == id } }.map { addressText($0) }
                                    ?? "Another address…"
                            })
                    }
                } else {
                    // The iOS New Event look: each field's name the hint inside it (owner, 2026-11-27).
                    HintFields(bleed: form.customers.isEmpty ? Edge.Set.all : [.horizontal, .bottom]) {
                        LabeledFieldRow(
                            label: "Name", text: $form.input.customerName, contentType: .name, labelInside: true,
                            error: form.errors["customerName"])
                        LabeledFieldRow(
                            label: "Phone", text: $form.input.customerPhone, keyboard: .phonePad,
                            contentType: .telephoneNumber, labelInside: true)
                        SwitchRow(OkToText.label, detail: OkToText.hint, isOn: $form.textOk)
                        LabeledFieldRow(
                            label: "Email", text: $form.input.customerEmail, keyboard: .emailAddress,
                            contentType: .emailAddress, labelInside: true, error: form.errors["customerEmail"]
                        )
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                    }
                }
            }
        }

        private var poolCard: some View {
            FormCard("Address") {
                HintFields(bleed: .all) {
                    LabeledFieldRow(
                        label: "Street address", text: $form.input.addressLine1, contentType: .streetAddressLine1,
                        labelInside: true, error: form.errors["addressLine1"], onFocusChange: { streetFocused = $0 }
                    )
                    .addressLookup(suggester, text: form.input.addressLine1, focused: streetFocused)
                    // Address suggestions as you type (owner, 2026-10-20), under the field.
                    if !suggester.items.isEmpty {
                        Grouped {
                            AddressSuggestionRows(suggester: suggester) { s in
                                form.input.addressLine1 = s.line1
                                form.input.city = s.city
                                form.input.state = s.state
                                form.input.postalCode = s.postalCode
                            }
                        }
                    }
                    LabeledFieldRow(label: "City", text: $form.input.city, contentType: .addressCity, labelInside: true)
                    LabeledFieldRow(
                        label: "State", text: $form.input.state, contentType: .addressState, labelInside: true
                    )
                    .textInputAutocapitalization(.characters)
                    .autocorrectionDisabled()
                    .onChange(of: form.input.state) { _, v in
                        if v.count > 2 { form.input.state = String(v.prefix(2)) }
                    }
                    LabeledFieldRow(
                        label: "ZIP", text: $form.input.postalCode, keyboard: .numberPad, contentType: .postalCode,
                        labelInside: true)
                }
            }
        }

        private var visitCard: some View {
            FormCard("Visit") {
                if form.jobTypes.count > 1 {
                    VStack(alignment: .leading, spacing: 4) {
                        FieldLabel("Job")
                        Segmented(
                            selection: $form.jobType, options: form.jobTypes.map(\.value),
                            label: { t in form.jobTypes.first { $0.value == t }?.label ?? "" }, title: "Job",
                            // Service, Repair, Leak, Inspection fit across a phone in equal
                            // segments (owner, 2026-10-20: "Repair is cut off").
                            fillsWidth: true, segmentPadding: 8)
                    }
                }
                // Which business the customer sees (2026-11-26), with a second business only.
                if form.showsBusiness {
                    BusinessField(choices: form.businessOptions, current: form.shownBusiness) { form.business = $0 }
                }
                if form.showsRepeat {
                    PlanRepeatPicker(
                        choice: $form.repeatChoice, days: $form.plan.days, once: true,
                        error: form.planErrors["weekdays"])
                }
                if form.isPlan {
                    planFields
                } else {
                    VStack(alignment: .leading, spacing: 4) {
                        FieldLabel("When")
                        Segmented(
                            selection: $form.when, options: NewJobForm.When.allCases, label: \.label, title: "When")
                    }
                }
                if form.when == .scheduled && !form.isPlan {
                    if let property = form.selectedProperty, form.mode == .existing {
                        VStack(alignment: .leading, spacing: 4) {
                            Button("Suggest Times") { suggest(property) }
                                .buttonStyle(.quiet)
                                .padding(.leading, -20)
                            if let picked = form.picked {
                                Text("Filled in: \(picked)").textRole(.secondary).foregroundStyle(Color.pass)
                            } else if !form.usualNote.isEmpty {
                                Text(form.usualNote).textRole(.secondary).foregroundStyle(Color.pass)
                            }
                        }
                    }
                    scheduleRow
                    ArrivalControls(
                        mode: Binding(
                            get: { form.windowMin == nil ? .exact : .window },
                            set: { form.windowMin = $0 == .exact ? nil : (form.windowMin ?? 120) }),
                        lengthMin: Binding(get: { form.windowMin ?? 120 }, set: { form.windowMin = $0 }),
                        start: nil, formStart: form.input.scheduleTime, timeZone: form.company.timeZone)
                }
                VStack(alignment: .leading, spacing: 4) {
                    SelectField(
                        label: "Tech", selection: $form.techId, options: form.techChoices, optionLabel: form.name)
                    if let error = form.errors["tech"] { FieldHint(text: error, error: true) }
                }
                // A plan's monthly price is part of starting it, so it stays in view.
                if form.isPlan {
                    feeField
                    // When the customer's monthly invoice is drafted (owner, 2026-11-15: "set the
                    // invoice date when setting up a new recurring job").
                    PlanInvoiceDayField(day: $form.plan.invoiceDay, shopDay: shopInvoiceDay(form.company.settings))
                }
            }
        }

        private var feeField: some View {
            OutlinedField(
                label: form.feeLabel, text: $form.fee, hint: form.feeHint, error: form.feeError, keyboard: .decimalPad)
        }

        /// What a call rarely needs, behind one row that opens in place (owner, 2026-10-29: "New Job
        /// in 20 seconds"); it says what's filled in, and opens by itself for a restored draft or an error.
        private var moreDetails: some View {
            VStack(alignment: .leading, spacing: 16) {
                Button {
                    withAnimation(Motion.smooth) { moreOpen.toggle() }
                } label: {
                    HStack(spacing: 12) {
                        VStack(alignment: .leading, spacing: 2) {
                            Text("More Details").textRole(.bodyEmphasis).foregroundStyle(Color.text)
                            Text(form.moreDetailsLine).textRole(.secondary).foregroundStyle(Color.textMuted)
                                .multilineTextAlignment(.leading)
                        }
                        Spacer(minLength: 0)
                        Image(systemName: "chevron.down")
                            .font(.system(size: 15, weight: .semibold))
                            .foregroundStyle(Color.textMuted)
                            .rotationEffect(.degrees(moreOpen ? 180 : 0))
                    }
                    .frame(maxWidth: .infinity, minHeight: minTarget, alignment: .leading)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .card()
                .accessibilityValue(moreOpen ? "Expanded" : "Collapsed")
                if moreOpen {
                    VStack(alignment: .leading, spacing: 16) {
                        if form.mode == .new {
                            OutlinedField(
                                label: "Other emails (optional)", text: $form.otherEmails,
                                hint: "They get reports too. Separate with spaces.", keyboard: .emailAddress
                            )
                            .textInputAutocapitalization(.never)
                            .autocorrectionDisabled()
                        }
                        if form.newPool {
                            SelectField(
                                label: "Pool type", selection: $form.poolType,
                                options: [nil] + PoolType.allCases.map { Optional($0) },
                                optionLabel: { $0?.label ?? "Not sure" })
                            SwitchRow("Has a spa", isOn: $form.hasSpa).padding(.horizontal, -16)
                            if form.gallonsInPool { gallonsField }
                            if !form.isMaintenance {
                                ShapePicker(
                                    value: form.shape, label: "Pool shape (optional)",
                                    hint: "Leave it blank if you don’t know yet; it can be set on the job’s Findings."
                                ) { form.shape = $0 }
                            }
                            OutlinedField(
                                label: "Access notes (optional)", text: $form.accessNotes,
                                hint: "Gate code, dog, where to park.", multiline: true)
                        }
                        if form.gallonsInBooking { gallonsField }
                        if form.showsSecondTech {
                            VStack(alignment: .leading, spacing: 4) {
                                SelectField(
                                    label: "Second tech (optional)", selection: $form.secondTech,
                                    options: [nil] + form.team.map { Optional($0.id) },
                                    optionLabel: { $0 == nil ? "None" : form.name($0) })
                                if let error = form.errors["secondTech"] { FieldHint(text: error, error: true) }
                            }
                        }
                        if form.isLeak && !form.feeItems.isEmpty && form.feeInMoreDetails {
                            SelectField(
                                label: "Detection price",
                                selection: Binding(
                                    get: { form.feeItems.first { dollars($0.cents) == form.fee } },
                                    set: { if let item = $0 { form.pickFee(item) } }),
                                options: [nil] + form.feeItems.map { Optional($0) },
                                optionLabel: { $0?.label ?? "Pick from the price book…" })
                        }
                        if form.feeInMoreDetails { feeField }
                        if form.showsRepairCall {
                            OutlinedField(
                                label: "What they said (optional)", text: $form.notes,
                                hint: "Shown to the tech with the job.", multiline: true)
                        } else {
                            OutlinedField(label: "Notes for the tech (optional)", text: $form.notes, multiline: true)
                        }
                    }
                    .card()
                }
            }
        }

        /// A plan's First visit and Time, then Visit length and Last visit, two to a row as on the
        /// website.
        private var planFields: some View {
            VStack(alignment: .leading, spacing: 16) {
                HStack(alignment: .top, spacing: 16) {
                    PlanDateField(
                        label: "First visit", value: $form.plan.startsOn, timeZone: form.company.timeZone,
                        start: form.today, hint: form.firstVisitHintText, error: form.planErrors["startsOn"]
                    )
                    .frame(maxWidth: .infinity, alignment: .leading)
                    PlanDateField(
                        label: "Time (optional)", value: $form.plan.time, kind: .time,
                        timeZone: form.company.timeZone, start: "09:00", optional: true, placeholder: "Any time",
                        clearLabel: "Any Time", hint: "Blank: route planning picks it.", error: form.planErrors["time"]
                    )
                    .frame(maxWidth: .infinity, alignment: .leading)
                }
                HStack(alignment: .top, spacing: 16) {
                    OutlinedField(
                        label: "Visit length (minutes)", text: $form.plan.minutes, error: form.planErrors["minutes"],
                        keyboard: .numberPad
                    )
                    .frame(maxWidth: .infinity)
                    PlanDateField(
                        label: "Last visit (optional)", value: $form.plan.endsOn, timeZone: form.company.timeZone,
                        start: form.plan.startsOn.isEmpty ? form.today : form.plan.startsOn, optional: true,
                        placeholder: "No end date", clearLabel: "No End Date", error: form.planErrors["endsOn"]
                    )
                    .frame(maxWidth: .infinity, alignment: .leading)
                }
            }
        }

        /// Date, Start and Hours on one row.
        private var scheduleRow: some View {
            HStack(alignment: .top, spacing: 8) {
                VStack(alignment: .leading, spacing: 4) {
                    FieldLabel("Date")
                    DatePicker("Date", selection: dateBinding, displayedComponents: .date)
                        .labelsHidden()
                        .environment(\.timeZone, zone)
                        .tint(Color.link)
                    if let error = form.errors["scheduleDate"] { FieldHint(text: error, error: true) }
                }
                VStack(alignment: .leading, spacing: 4) {
                    FieldLabel("Start")
                    DatePicker("Start", selection: timeBinding, displayedComponents: .hourAndMinute)
                        .labelsHidden()
                        .environment(\.timeZone, zone)
                        .tint(Color.link)
                    if let error = form.errors["scheduleTime"] { FieldHint(text: error, error: true) }
                }
                OutlinedField(
                    label: "Hours", text: $form.hours, error: form.errors["hours"], keyboard: .decimalPad, numeric: true
                )
                .frame(minWidth: 64)
            }
        }

        @ViewBuilder private var calledCard: some View {
            if form.showsRepairCall {
                // From the Customer on a repair (owner, 2026-10-19): what they need, then each
                // repair added with Add Additional Repair (owner, 2026-10-22); each fills its price.
                FormCard(NewJobForm.fromCustomerTitle) {
                    ForEach(Array(form.repairs.enumerated()), id: \.element.id) { index, entry in
                        repairFields(index: index, entry: entry)
                    }
                    HStack(spacing: 12) {
                        Button {
                            form.addAdditionalRepair()
                        } label: {
                            Label(RepairLabels.add, systemImage: "plus")
                        }
                        .buttonStyle(.secondary)
                        Spacer(minLength: 0)
                        if form.repairs.count > 1 {
                            Text(verbatim: "\(RepairLabels.total) \(formatCents(form.repairsTotalCents))")
                                .textRole(.bodyEmphasis)
                                .monospacedDigit()
                        }
                    }
                    FieldHint(text: RepairLabels.footer)
                }
            } else if form.showsBooking && !form.questions.isEmpty {
                // The shop's own booking questions stay in view; gallons and notes are under More Details.
                FormCard(NewJobForm.fromCustomerTitle) {
                    ForEach(form.questions) { question in
                        switch question.kind {
                        case .multi:
                            // Tap all that apply, as pills (Pool Inspection's features, 2026-10-20).
                            VStack(alignment: .leading, spacing: 8) {
                                FieldLabel(question.label)
                                FlowRow(spacing: 8) {
                                    ForEach(question.options, id: \.self) { option in
                                        let on = form.isPicked(question.key, option)
                                        ChoicePill(title: option, isOn: on) {
                                            form.setPicked(question.key, option, !on)
                                        }
                                    }
                                }
                                .accessibilityElement(children: .contain)
                                .accessibilityLabel(question.label)
                            }
                        case .single:
                            SelectField(
                                label: question.label,
                                selection: Binding(
                                    get: { form.answer(question.key) }, set: { form.setAnswer(question.key, $0) }),
                                options: [""] + question.options, optionLabel: { $0.isEmpty ? "Not asked" : $0 })
                        case .text:
                            OutlinedField(
                                label: question.label,
                                text: Binding(
                                    get: { form.answer(question.key) }, set: { form.setAnswer(question.key, $0) }))
                        }
                    }
                }
            }
        }

        /// One repair: its menu (or Something else, typed) and its price; an added one has Remove.
        @ViewBuilder private func repairFields(index: Int, entry: NewJobForm.RepairEntry) -> some View {
            let errors = form.repairErrors.indices.contains(index) ? form.repairErrors[index] : nil
            VStack(alignment: .leading, spacing: 16) {
                if index > 0 {
                    Divider()
                    HStack {
                        Text(RepairLabels.additional).textRole(.bodyEmphasis)
                        Spacer(minLength: 0)
                        Button(RepairLabels.remove, role: .destructive) {
                            form.removeAdditionalRepair(entry.id)
                        }
                        .buttonStyle(.danger(size: .small))
                        .accessibilityLabel("\(RepairLabels.remove) \(RepairLabels.additional.lowercased()) \(index)")
                    }
                }
                if !form.repairItems.isEmpty {
                    SelectField(
                        label: index == 0 ? RepairLabels.first : RepairLabels.item,
                        selection: Binding(get: { entry.draft.pick }, set: { form.chooseRepair(entry.id, pick: $0) }),
                        options: form.repairPicks, optionLabel: { form.repairChoiceLabel($0) })
                }
                if form.repairIsTyped(entry) {
                    OutlinedField(
                        label: form.repairItems.isEmpty
                            ? (index == 0 ? RepairLabels.first : RepairLabels.item) : RepairLabels.description,
                        text: Binding(
                            get: { entry.draft.description }, set: { form.setRepairDescription(entry.id, $0) }),
                        error: errors?.description)
                }
                OutlinedField(
                    label: RepairLabels.price,
                    text: Binding(get: { entry.draft.price }, set: { form.setRepairPrice(entry.id, $0) }),
                    error: errors?.price, keyboard: .decimalPad)
            }
        }

        /// Gallons (optional), saved on the pool (owner, 2026-10-19: it replaced "Size of the pool").
        private var gallonsField: some View {
            OutlinedField(
                label: NewJobForm.gallonsLabel,
                text: Binding(get: { form.gallons }, set: { form.gallons = $0 }),
                placeholder: "20,000", hint: NewJobForm.gallonsHint, error: form.gallonsError, keyboard: .numberPad)
        }

        private var suggestionsSheet: some View {
            NavigationStack {
                ScrollView {
                    VStack(alignment: .leading, spacing: 12) {
                        if let note = suggestions?.note {
                            Text(note).textRole(.secondary).foregroundStyle(Color.textMuted)
                        }
                        if let list = suggestions?.list, !list.isEmpty {
                            SuggestionList(suggestions: list) { s in
                                form.use(s)
                                suggestions = nil
                            }
                        }
                    }
                    .padding(16)
                }
                .background(Color.bg)
                .navigationTitle("Suggested Times")
                .navigationBarTitleDisplayMode(.inline)
                .toolbar {
                    ToolbarItem(placement: .cancellationAction) { Button("Close") { suggestions = nil } }
                }
            }
            .sheetPresentation(detents: [.medium, .large])
        }

        // MARK: - Actions

        /// Start Plan: the server starts it, then a sync brings the customer, pool, plan and visits
        /// here before the customer's page opens.
        private func startPlan() {
            guard !starting else { return }
            planProblem = nil
            starting = true
            Task {
                defer { starting = false }
                do {
                    let customer = try await form.startPlan(LenientRPC(client: app.client))
                    await sync.syncNow()
                    // The new pool's gallons, now that its row is here.
                    form.savePlanGallons()
                    draft.clear()
                    saved += 1
                    onPlanStarted(customer)
                } catch NewJobFormError.invalid {
                    // The fields show what to fix.
                } catch {
                    planProblem = userMessage(error)
                }
            }
        }

        private func save() {
            // Each save makes a customer, pool and job of their own: one per screen.
            guard !created else { return }
            do {
                let id = try form.save()
                created = true
                saved += 1
                draft.clear()
                onCreated(id)
            } catch NewJobFormError.invalid {
                // The fields show what to fix.
            } catch {
                saveProblem = userMessage(error)
            }
        }

        /// Suggest Times for the chosen pool, from the routes on this phone.
        private func suggest(_ property: Row) {
            let ctx = scheduleContext(sync.store, company: form.company, userId: form.userId)
            let location: LatLng? = {
                guard let lat = property["latitude"]?.number, let lng = property["longitude"]?.number else {
                    return nil
                }
                return LatLng(lat: lat, lng: lng)
            }()
            let minutes = Double(form.hours).map { Int(($0 * 60).rounded()) } ?? ctx.settings.jobMinutes
            let team = teamMembers(sync.store, kv: sync.kv, companyId: form.company.id, userId: form.userId)
            do {
                let found = try suggestTimes(
                    location: location, durationMin: minutes, excluding: nil,
                    jobs: scheduleJobs(sync.store, companyId: form.company.id), ctx: ctx, team: team,
                    drive: DriveTimes())
                suggestions = (found.suggestions, found.note)
            } catch {
                suggestions = ([], userMessage(error))
            }
        }

        // MARK: - Dates (stored as YYYY-MM-DD and HH:MM in the shop's time zone)

        private func dollars(_ cents: Cents) -> String { String(format: "%d.%02d", cents / 100, cents % 100) }

        private var zone: TimeZone { TimeZone(identifier: form.company.timeZone) ?? .current }

        private var dateBinding: Binding<Date> {
            Binding(
                get: { zonedInstant(form.input.scheduleDate, 12 * 60, timeZone: form.company.timeZone) ?? Date() },
                set: { form.input.scheduleDate = localDay($0, timeZone: form.company.timeZone) })
        }

        private var timeBinding: Binding<Date> {
            Binding(
                get: {
                    zonedInstant(
                        form.input.scheduleDate.isEmpty ? form.today : form.input.scheduleDate,
                        clockToMinutes(form.input.scheduleTime.isEmpty ? "09:00" : form.input.scheduleTime),
                        timeZone: form.company.timeZone) ?? Date()
                },
                set: { form.input.scheduleTime = minutesToClock(localMinutes($0, timeZone: form.company.timeZone)) })
        }
    }

    /// New Job's and New Quote's Business row (2026-11-26): "Business" and the business's name;
    /// tapping offers both, a check on the current one, as on the job page. The website's BusinessField.
    struct BusinessField: View {
        var choices: [BusinessChoice]
        var current: Business
        var pick: (Business) -> Void

        var body: some View {
            let name = choices.first { $0.value == current }?.label ?? ""
            HStack(spacing: CGFloat(Spacing.rowItems)) {
                Text(SecondBusinessText.jobRow).textRole(.body).foregroundStyle(Color.text)
                Spacer(minLength: 0)
                Menu {
                    ForEach(choices, id: \.value) { choice in
                        Button {
                            pick(choice.value)
                        } label: {
                            if choice.value == current {
                                Label(choice.label, systemImage: "checkmark")
                            } else {
                                Text(choice.label)
                            }
                        }
                    }
                } label: {
                    MenuValue(text: name)
                }
                .accessibilityLabel(SecondBusinessText.jobRow)
                .accessibilityValue(name)
            }
            .frame(maxWidth: .infinity, minHeight: minTarget, alignment: .leading)
        }
    }

    /// A section label over a card of outlined fields 16 apart (the website's form sections).
    struct FormCard<Content: View>: View {
        var title: String
        @ViewBuilder var content: Content

        init(_ title: String, @ViewBuilder content: () -> Content) {
            self.title = title
            self.content = content()
        }

        var body: some View {
            VStack(alignment: .leading, spacing: 8) {
                SectionLabel(title)
                VStack(alignment: .leading, spacing: 16) { content }.card()
            }
        }
    }
#endif
