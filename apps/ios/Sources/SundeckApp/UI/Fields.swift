#if os(iOS)
    import SwiftUI

    // Fields, selects, switches, search, checks and dates (spec 3.14).
    //
    // Fields are iOS inset grouped rows (owner, 2026-12-18: "These text boxes don't feel very
    // iOS/Swift"; docs/design/2026-12-18-grouped-fields.md): the label on the left, the value
    // filling the rest, hairlines between rows, no outlined boxes. Fields that belong together sit
    // in one `Grouped` (or `FormCard`) card; a field on its own is a one-row card.
    //
    //     Grouped {
    //         SelectField(label: "Tech", selection: $tech, options: techs, optionLabel: \.name)
    //         DateField(label: "Date", selection: $date)
    //         OutlinedField(label: "Hours", text: $hours, keyboard: .decimalPad)
    //     }
    //     SearchField(text: $query, placeholder: "Customer name or job number")
    //     SwitchRow("Text the customer", isOn: $text)
    //     RoundCheck(done: item.done)

    extension EnvironmentValues {
        /// Inside a grouped card (`Grouped`, `FormCard`): a field is a row of the card, not a card
        /// of its own.
        @Entry var inFieldGroup = false
        /// Inside a padded `.card()`: a field is a row lined up with the card's text (no side
        /// padding), not a card of its own.
        @Entry var inPaddedCard = false
    }

    /// A label longer than this goes above its value in the row, not beside it (the website's
    /// LONG_LABEL).
    let longFieldLabel = 18

    private struct FieldBox: ViewModifier {
        var error: Bool
        var focused: Bool
        var minHeight: CGFloat

        func body(content: Content) -> some View {
            let shape = RoundedRectangle(cornerRadius: CGFloat(Radius.field), style: .continuous)
            content
                .textRole(.body)
                .foregroundStyle(Color.text)
                .padding(.horizontal, 12)
                .padding(.vertical, 8)
                .frame(maxWidth: .infinity, minHeight: minHeight, alignment: .leading)
                .background(shape.fill(Color.fill))
                .overlay {
                    if error { shape.strokeBorder(Color.fail, lineWidth: 2) }
                }
                .overlay {
                    // A 3 pt focus ring outside the field, 1 pt from it.
                    if focused {
                        RoundedRectangle(cornerRadius: CGFloat(Radius.field) + 4, style: .continuous)
                            .strokeBorder(Color.focus, lineWidth: 3)
                            .padding(-4)
                    }
                }
                // A drag in a field moves the cursor, never the page (owner, 2026-10-20).
                .keepsHorizontalDrags()
        }
    }

    extension View {
        /// A loose field that isn't a row of a form (search, a caption, a note under a step): the
        /// iOS search field's filled gray (`fill`, radius 10), no outline (2026-12-18). A 2 pt
        /// `fail` edge with an error; the focus ring while focused.
        func fieldBox(error: Bool = false, focused: Bool = false, minHeight: CGFloat = minTarget) -> some View {
            modifier(FieldBox(error: error, focused: focused, minHeight: minHeight))
        }
    }

    private struct FieldRowFrame: ViewModifier {
        var minHeight: CGFloat
        @Environment(\.inFieldGroup) private var inGroup
        @Environment(\.inPaddedCard) private var inCard

        func body(content: Content) -> some View {
            let row =
                content
                .padding(.horizontal, !inGroup && inCard ? 0 : CGFloat(Spacing.rowHorizontal))
                .frame(maxWidth: .infinity, minHeight: minHeight, alignment: .leading)
            if inGroup || inCard {
                row
            } else {
                row.background(
                    Color.surface,
                    in: RoundedRectangle(cornerRadius: CGFloat(Radius.grouped), style: .continuous))
            }
        }
    }

    extension View {
        /// A row of a form card: 16 in at the sides, at least `minHeight` tall. In a padded
        /// `.card()` it lines up with the card's text; elsewhere outside a grouped card
        /// (`Grouped`, `FormCard`) it is a one-row card of its own.
        func fieldRow(minHeight: CGFloat = minTarget) -> some View {
            modifier(FieldRowFrame(minHeight: minHeight))
        }

        /// Fields in a padded `.card()` among other content: rows of that card (no card of their
        /// own), their text lined up with the card's.
        func fieldsInCard() -> some View {
            environment(\.inFieldGroup, true)
                .padding(.horizontal, -CGFloat(Spacing.rowHorizontal))
        }

        /// A row of a `FormCard` that isn't a field (a segmented control with its label, a
        /// button): padded like a list row.
        func formRow() -> some View {
            padding(.horizontal, CGFloat(Spacing.rowHorizontal))
                .padding(.vertical, CGFloat(Spacing.rowVertical))
                .frame(maxWidth: .infinity, alignment: .leading)
        }
    }

    /// A field's label above it (body medium, `text`); "(optional)" is part of the text.
    struct FieldLabel: View {
        var text: String

        init(_ text: String) { self.text = text }

        var body: some View {
            Text(text).textRole(.bodyMedium).foregroundStyle(Color.text)
        }
    }

    /// The hint or error under a field.
    struct FieldHint: View {
        var text: String
        var error = false

        var body: some View {
            Text(text).textRole(.secondary).foregroundStyle(error ? Color.fail : Color.textMuted)
        }
    }

    /// A row's label (body, `text`): on the left, or above a long one's value.
    private struct RowLabel: View {
        var text: String

        var body: some View {
            Text(text).textRole(.body).foregroundStyle(Color.text)
        }
    }

    /// The error, else the hint, under a row's value, inside the row.
    struct RowNotes: View {
        var hint: String?
        var error: String?

        var body: some View {
            if let error {
                FieldHint(text: error, error: true).padding(.bottom, 10)
            } else if let hint {
                FieldHint(text: hint).padding(.bottom, 10)
            }
        }
    }

    /// A text field as a row of a form card (the name is kept from when fields were outlined
    /// boxes): the label on the left and the text filling the rest, no box; an optional unit at
    /// the end ("gal"), and a hint or error under it. Numbers (`numeric`, a number or decimal
    /// pad) sit at the row's end. A long label, and `multiline` (a text area at least 96 tall,
    /// growing), put the label above the text. On its own it is a one-row card.
    struct OutlinedField: View {
        var label: String
        @Binding var text: String
        var placeholder = ""
        var hint: String?
        var error: String?
        var unit: String?
        var keyboard: UIKeyboardType = .default
        var multiline = false
        /// Tabular and at the row's end (short money and number fields).
        var numeric = false
        /// The form's shared focus and this field's key in it, so the keyboard bar's Previous and
        /// Next move between fields (`.keyboardBar`, owner 2026-10-20). nil: the field's own.
        var chain: FocusState<String?>.Binding? = nil
        var chainKey: String? = nil
        /// Told when the field gets or lets go of the keyboard (address suggestions).
        var onFocusChange: ((Bool) -> Void)? = nil
        @FocusState private var focused: Bool

        private var isFocused: Bool {
            if let chain, let chainKey { return chain.wrappedValue == chainKey }
            return focused
        }

        private var atEnd: Bool { numeric || keyboard == .decimalPad || keyboard == .numberPad }

        var body: some View {
            VStack(alignment: .leading, spacing: 0) {
                if multiline {
                    RowLabel(text: label).padding(.top, 10)
                    input(trailing: false)
                } else {
                    // The label beside the value; above it only when the two don't fit side by
                    // side (a long label, large text).
                    ViewThatFits(in: .horizontal) {
                        HStack(spacing: 12) {
                            RowLabel(text: label).fixedSize()
                            input(trailing: atEnd).frame(minWidth: 88)
                        }
                        VStack(alignment: .leading, spacing: 0) {
                            RowLabel(text: label).padding(.top, 10)
                            input(trailing: false)
                        }
                    }
                }
                RowNotes(hint: hint, error: error)
            }
            .fieldRow(minHeight: multiline ? 96 : minTarget)
        }

        private func input(trailing: Bool) -> some View {
            HStack(spacing: 8) {
                TextField(
                    "", text: $text,
                    prompt: Text(placeholder).foregroundStyle(Color.placeholder),
                    axis: multiline ? .vertical : .horizontal
                )
                .lineLimit(multiline ? 3...100 : 1...1)
                .textRole(.body)
                .foregroundStyle(Color.text)
                .keyboardType(keyboard)
                .multilineTextAlignment(trailing ? .trailing : .leading)
                .monospacedDigit()
                .modifier(ChainFocus(chain: chain, key: chainKey, own: $focused))
                .phoneTyping($text, active: keyboard == .phonePad && isFocused)
                .onChange(of: isFocused) { _, now in onFocusChange?(now) }
                .accessibilityLabel(label)
                if let unit {
                    Text(unit).textRole(.secondary).foregroundStyle(Color.textMuted)
                }
            }
            .padding(.vertical, multiline ? 8 : 0)
            // One line sits in the middle of its row, at its end for numbers; notes start at the top.
            .frame(
                maxWidth: .infinity, minHeight: multiline ? 72 : minTarget,
                alignment: multiline ? .topLeading : (trailing ? .trailing : .leading)
            )
            // A drag in a field moves the cursor, never the page (owner, 2026-10-20).
            .keepsHorizontalDrags()
        }
    }

    /// Text fields whose names are the gray hint inside them (`LabeledFieldRow(labelInside:)`), one
    /// to a row with hairlines between, filling the card they sit in, as in iOS Calendar's New
    /// Event (owner, 2026-11-27; the website's HINT_FIELDS). `bleed`: the card's edges the rows
    /// reach, the top too when they start the card. In a grouped card (`FormCard`) they are rows
    /// of it already, so `bleed` is ignored.
    ///
    ///     FormCard("Address") { HintFields { LabeledFieldRow(label: "City", …, labelInside: true) } }
    struct HintFields<Content: View>: View {
        var bleed: Edge.Set = [.horizontal, .bottom]
        @ViewBuilder var content: Content
        @Environment(\.inFieldGroup) private var inGroup

        var body: some View {
            let inset = CGFloat(Spacing.cardPadding)
            let row = CGFloat(Spacing.rowHorizontal)
            VStack(spacing: 0) {
                Group(subviews: content) { rows in
                    ForEach(rows) { item in
                        if item.id != rows.first?.id { Hairline().padding(.leading, inGroup ? row : inset) }
                        // The row's own 16 plus 4: its text lines up with the card's 20.
                        item.padding(.horizontal, inGroup ? 0 : inset - row)
                    }
                }
            }
            .padding(inGroup ? [] : bleed, -inset)
        }
    }

    /// A phone field formats its number as it's typed (core `formatPhoneTyping`, owner
    /// 2026-10-20), only while it has the keyboard, so a saved number that's loaded in isn't
    /// changed. The value it sets itself is skipped, so it isn't formatted twice.
    private struct PhoneTyping: ViewModifier {
        @Binding var text: String
        var active: Bool
        @State private var set: String?

        func body(content: Content) -> some View {
            content.onChange(of: text) { old, new in
                if new == set {
                    set = nil
                    return
                }
                guard active else { return }
                let next = phoneTypingEdit(previous: old, raw: new)
                if next != new {
                    set = next
                    text = next
                }
            }
        }
    }

    extension View {
        func phoneTyping(_ text: Binding<String>, active: Bool) -> some View {
            modifier(PhoneTyping(text: text, active: active))
        }
    }

    /// A field focused by the form's shared focus when it has a key in it, else by its own.
    private struct ChainFocus: ViewModifier {
        var chain: FocusState<String?>.Binding?
        var key: String?
        var own: FocusState<Bool>.Binding

        func body(content: Content) -> some View {
            if let chain, let key {
                content.focused(chain, equals: key)
            } else {
                content.focused(own)
            }
        }
    }

    extension View {
        /// The bar over the keyboard on a form (owner, 2026-10-20): Previous and Next move
        /// through the fields in `order` (a number pad has no return key), Done puts the keyboard
        /// away. Attach once, on the form; give each field the same `focus` and its key.
        /// `onlyWhenFocused`: the bar shows only while one of these fields has the keyboard, for a
        /// part of a page whose other fields aren't in `order` (the visit's Chemicals card).
        func keyboardBar(_ focus: FocusState<String?>.Binding, order: [String], onlyWhenFocused: Bool = false)
            -> some View
        {
            modifier(KeyboardBar(focus: focus, order: order, onlyWhenFocused: onlyWhenFocused))
        }
    }

    private struct KeyboardBar: ViewModifier {
        var focus: FocusState<String?>.Binding
        var order: [String]
        var onlyWhenFocused = false

        func body(content: Content) -> some View {
            content.toolbar {
                if !onlyWhenFocused || focus.wrappedValue.map { order.contains($0) } == true {
                    ToolbarItemGroup(placement: .keyboard) {
                        Button(KeyboardBarText.previous) {
                            focus.wrappedValue = fieldStep(order, from: focus.wrappedValue, by: -1)
                        }
                        .disabled(fieldStep(order, from: focus.wrappedValue, by: -1) == nil)
                        Button(KeyboardBarText.next) {
                            focus.wrappedValue = fieldStep(order, from: focus.wrappedValue, by: 1)
                        }
                        .disabled(fieldStep(order, from: focus.wrappedValue, by: 1) == nil)
                        Spacer()
                        Button(KeyboardBarText.done) { focus.wrappedValue = nil }.fontWeight(.semibold)
                    }
                }
            }
        }
    }

    /// A choice as a row of a form card: the label on the left, the chosen value at the row's end
    /// in `textMuted` with an up-down chevron; tapping opens the system menu. A long label goes
    /// above, the value then under it in `link`. With no label the value fills the row. On its own
    /// it is a one-row card.
    struct SelectField<Value: Hashable>: View {
        var label: String?
        @Binding var selection: Value
        var options: [Value]
        var optionLabel: (Value) -> String
        var hint: String? = nil
        var error: String? = nil

        var body: some View {
            VStack(alignment: .leading, spacing: 0) {
                Menu {
                    Picker(label ?? "", selection: $selection) {
                        ForEach(options, id: \.self) { Text(optionLabel($0)).tag($0) }
                    }
                } label: {
                    menuLabel
                }
                .accessibilityLabel(label ?? "")
                .accessibilityValue(optionLabel(selection))
                RowNotes(hint: hint, error: error)
            }
            .fieldRow()
        }

        @ViewBuilder private var menuLabel: some View {
            let value = optionLabel(selection)
            if let label, label.count > longFieldLabel {
                VStack(alignment: .leading, spacing: 2) {
                    Text(label).textRole(.body).foregroundStyle(Color.text)
                    HStack(spacing: 6) {
                        Text(value).textRole(.body).foregroundStyle(Color.link).multilineTextAlignment(.leading)
                        UpDownChevron(color: .link)
                        Spacer(minLength: 0)
                    }
                }
                .padding(.vertical, 10)
                .frame(maxWidth: .infinity, minHeight: minTarget, alignment: .leading)
                .contentShape(Rectangle())
            } else if let label {
                HStack(spacing: 12) {
                    Text(label).textRole(.body).foregroundStyle(Color.text).layoutPriority(1)
                    Spacer(minLength: 8)
                    Text(value).textRole(.body).foregroundStyle(Color.textMuted).multilineTextAlignment(.trailing)
                    UpDownChevron(color: .textMuted)
                }
                .frame(maxWidth: .infinity, minHeight: minTarget)
                .contentShape(Rectangle())
            } else {
                HStack(spacing: 12) {
                    Text(value).textRole(.body).foregroundStyle(Color.text).multilineTextAlignment(.leading)
                    Spacer(minLength: 8)
                    UpDownChevron(color: .textMuted)
                }
                .frame(maxWidth: .infinity, minHeight: minTarget)
                .contentShape(Rectangle())
            }
        }
    }

    /// iOS's `chevron.up.chevron.down` after a menu's value.
    struct UpDownChevron: View {
        var color: Color

        var body: some View {
            Image(systemName: "chevron.up.chevron.down")
                .font(.footnote)
                .foregroundStyle(color)
                .accessibilityHidden(true)
        }
    }

    /// The compact select in a settings row ("Directions open in"): the value in `textMuted` and an
    /// up-down chevron at the row's end, as iOS Settings shows a menu (no box, 2026-12-18).
    struct CompactSelect<Value: Hashable>: View {
        var title: String
        @Binding var selection: Value
        var options: [Value]
        var optionLabel: (Value) -> String

        var body: some View {
            Menu {
                Picker(title, selection: $selection) {
                    ForEach(options, id: \.self) { Text(optionLabel($0)).tag($0) }
                }
            } label: {
                HStack(spacing: 6) {
                    Text(optionLabel(selection)).textRole(.body).foregroundStyle(Color.textMuted)
                    UpDownChevron(color: .textMuted)
                }
                .frame(minHeight: minTarget)
                .contentShape(Rectangle())
            }
            .accessibilityLabel(title)
            .accessibilityValue(optionLabel(selection))
        }
    }

    /// The search field (Jobs, Customers): magnifying glass, placeholder, a clear button while it
    /// has text. Filters as you type; no Search button.
    struct SearchField: View {
        @Binding var text: String
        var placeholder: String
        @FocusState private var focused: Bool

        var body: some View {
            HStack(spacing: 8) {
                Image(systemName: "magnifyingglass").foregroundStyle(Color.textMuted).accessibilityHidden(true)
                TextField("", text: $text, prompt: Text(placeholder).foregroundStyle(Color.placeholder))
                    .focused($focused)
                    .submitLabel(.search)
                    .autocorrectionDisabled()
                    .accessibilityLabel(placeholder)
                if !text.isEmpty {
                    Button {
                        text = ""
                    } label: {
                        Image(systemName: "xmark.circle.fill")
                            .foregroundStyle(Color.textMuted)
                            .frame(width: 32, height: 32)
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("Clear Search")
                }
            }
            .fieldBox(focused: focused)
        }
    }

    /// A row with its label on the left and the system switch on the right (on: `pass`).
    struct SwitchRow: View {
        var title: String
        var detail: String?
        @Binding var isOn: Bool
        /// Padded like a list row; off among outlined fields (New Job, New Quote), whose card
        /// already sets the margin.
        var inset = true

        init(_ title: String, detail: String? = nil, isOn: Binding<Bool>, inset: Bool = true) {
            self.title = title
            self.detail = detail
            _isOn = isOn
            self.inset = inset
        }

        var body: some View {
            Toggle(isOn: $isOn) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(title).textRole(.body).foregroundStyle(Color.text)
                    if let detail { Text(detail).textRole(.secondary).foregroundStyle(Color.textMuted) }
                }
            }
            .tint(Color.pass)
            .padding(.horizontal, inset ? CGFloat(Spacing.rowHorizontal) : 0)
            .padding(.vertical, CGFloat(Spacing.rowVertical))
            .frame(minHeight: minTarget)
        }
    }

    /// The round check of maintenance checklist items and Getting Started: a 2 pt
    /// `controlBorder` ring to do; `pass` with a white check when done.
    struct RoundCheck: View {
        var done: Bool

        var body: some View {
            ZStack {
                if done {
                    Circle().fill(Color.pass)
                        .transition(.scale(scale: 0.4).combined(with: .opacity))
                    Image(systemName: "checkmark")
                        .font(.system(size: 12, weight: .heavy))
                        .foregroundStyle(Color.onStatus)
                        .transition(.scale(scale: 0.4).combined(with: .opacity))
                } else {
                    Circle().strokeBorder(Color.controlBorder, lineWidth: 2)
                }
            }
            // Ticking a step pops the check in.
            .animation(Motion.bouncy, value: done)
            .frame(width: 24, height: 24)
            .accessibilityHidden(true)
        }
    }

    /// A date (and optionally time) as a row of a form card: the label on the left, the system's
    /// compact picker (a gray pill: "Oct 19, 2026", "9:00 AM") at the row's end, an error under
    /// it. On its own it is a one-row card.
    struct DateField: View {
        var label: String
        @Binding var selection: Date
        var components: DatePickerComponents = [.date]
        var error: String? = nil

        var body: some View {
            VStack(alignment: .leading, spacing: 0) {
                HStack(spacing: 12) {
                    Text(label).textRole(.body).foregroundStyle(Color.text)
                    Spacer(minLength: 8)
                    DatePicker(label, selection: $selection, displayedComponents: components)
                        .labelsHidden()
                        .datePickerStyle(.compact)
                        .tint(Color.link)
                }
                .padding(.vertical, 5)
                .frame(minHeight: minTarget)
                RowNotes(error: error)
            }
            .fieldRow()
        }
    }
#endif
