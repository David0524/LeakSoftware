#if os(iOS)
    import SundeckCore
    import SwiftUI

    /// Exact Time or Window, in Job › Schedule's Arrival sheet and on New Job (owner, 2026-12-17).
    enum ArrivalMode: Hashable, CaseIterable {
        case exact, window

        var label: String { self == .exact ? ArrivalWords.exact : ArrivalWords.window }
    }

    /// Under the arrival controls: "The customer is told 9:00–11:00 AM. …", an exact time, or
    /// "Pick a start time." while Window has no start yet.
    func arrivalHelpText(window: Bool, start: String, lengthMin: Int) -> String {
        guard window else { return ArrivalWords.help(nil) }
        guard let from = clockMinutes(start) else { return ArrivalWords.pickStart }
        return ArrivalWords.help(WindowMinutes(fromMin: from, toMin: min(from + lengthMin, 1439)))
    }

    /// "09:30" → 570; nil when it isn't a time.
    func clockMinutes(_ clock: String) -> Int? {
        let p = clock.split(separator: ":").compactMap { Int($0) }
        guard p.count == 2, (0..<24).contains(p[0]), (0..<60).contains(p[1]) else { return nil }
        return p[0] * 60 + p[1]
    }

    /// Arrival, Window Starts and Length: the website's `ArrivalFields`.
    struct ArrivalControls: View {
        @Binding var mode: ArrivalMode
        @Binding var lengthMin: Int
        /// The window's start ("HH:MM"); nil where the form's own Start is the start (New Job).
        var start: Binding<String>?
        /// For the help line when `start` is nil.
        var formStart: String = ""
        var timeZone: String

        var body: some View {
            VStack(alignment: .leading, spacing: 8) {
                SectionLabel(ArrivalWords.label)
                Segmented(
                    selection: $mode, options: ArrivalMode.allCases, label: { $0.label }, title: ArrivalWords.label,
                    fillsWidth: true)
                if mode == .window {
                    if let start {
                        PlanDateField(
                            label: ArrivalWords.start, value: start, kind: .time, timeZone: timeZone, start: "09:00"
                        )
                        .padding(.top, 8)
                    }
                    SectionLabel(ArrivalWords.length)
                        .padding(.top, 8)
                    Segmented(
                        selection: $lengthMin, options: windowLengths, label: { windowLengthLabel($0) },
                        title: ArrivalWords.length, fillsWidth: true)
                }
                Text(
                    arrivalHelpText(
                        window: mode == .window, start: start?.wrappedValue ?? formStart, lengthMin: lengthMin)
                )
                .textRole(.secondary)
                .foregroundStyle(Color.textMuted)
                .accessibilityAddTraits(.updatesFrequently)
            }
        }
    }

    /// Job › Schedule › Arrival: what the customer is told, an exact time or a window, saved
    /// through the sync layer (core `arrivalChange`).
    struct ArrivalSheet: View {
        var job: ScheduleJob
        var timeZone: String
        /// The change to save; the sheet closes after.
        var save: (JobChange) -> Void
        @Environment(\.dismiss) private var dismiss
        @State private var mode = ArrivalMode.exact
        @State private var start = ""
        @State private var lengthMin = 120
        @State private var loaded = false

        var body: some View {
            FormSheet(title: ArrivalWords.label) {
                ArrivalControls(mode: $mode, lengthMin: $lengthMin, start: $start, timeZone: timeZone)
                Button("Save") {
                    let window = mode == .window ? ArrivalPick(time: start, lengthMin: lengthMin) : nil
                    if let change = try? arrivalChange(job, window, timeZone) { save(change) }
                    dismiss()
                }
                .buttonStyle(.primary(fullWidth: true, size: .field))
                .disabled(mode == .window && clockMinutes(start) == nil)
            }
            .onAppear {
                guard !loaded else { return }
                loaded = true
                let length = windowLength(job)
                mode = length == nil ? .exact : .window
                lengthMin = length ?? 120
                start =
                    (try? windowStartClock(job, timeZone)) ?? job.scheduledStart.map {
                        clockText(localMinutes(parseISODate($0) ?? Date(), timeZone: timeZone))
                    } ?? "09:00"
            }
        }

        private func clockText(_ minutes: Int) -> String { String(format: "%02d:%02d", minutes / 60, minutes % 60) }
    }
#endif
