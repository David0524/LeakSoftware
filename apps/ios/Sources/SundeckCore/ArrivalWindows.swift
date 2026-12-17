import Foundation

// Arrival windows (owner, 2026-12-17; docs/plans/arrival-windows.md). Port of route-plan.ts's
// window rules: a job's `arrival_from`/`arrival_to` are the window the customer was told (both or
// neither), and the planned arrival (`scheduled_start`) moves inside it.

/// How long a window may be, in minutes: Window's Length choices (`WINDOW_LENGTHS`).
public let windowLengths = [60, 120, 180, 240]

/// "1 hr", "2 hr": a Length segment.
public func windowLengthLabel(_ min: Int) -> String { "\(ECMA.numberString(Double(min) / 60)) hr" }

private func present(_ s: String?) -> Bool { !(s ?? "").isEmpty }

/// Whether a job has an arrival window: the customer was told "between … and …".
public func hasWindow(_ job: some ArrivalFields) -> Bool { present(job.arrivalFrom) && present(job.arrivalTo) }

/// A window as minutes after midnight on its job's own day.
public struct WindowMinutes: Codable, Equatable, Hashable, Sendable {
    public var fromMin: Int
    public var toMin: Int

    public init(fromMin: Int, toMin: Int) {
        self.fromMin = fromMin
        self.toMin = toMin
    }
}

/// A job's window as minutes after midnight on its own day, or nil without one. A window that
/// runs past midnight ends at 23:59.
public func windowMinutes(_ job: some ArrivalFields, _ timeZone: String) throws -> WindowMinutes? {
    guard present(job.arrivalFrom), present(job.arrivalTo), let from = ECMA.parseDate(job.arrivalFrom!),
        let to = ECMA.parseDate(job.arrivalTo!), to > from
    else { return nil }
    let fromMin = try localMinutes(job.arrivalFrom!, timeZone)
    return WindowMinutes(fromMin: fromMin, toMin: min(fromMin + Int(ECMA.round((to - from) / 60_000)), 24 * 60 - 1))
}

/// The columns a window sets.
public struct WindowColumns: Codable, Equatable, Sendable {
    public var arrivalFrom: String
    public var arrivalTo: String

    public init(arrivalFrom: String, arrivalTo: String) {
        self.arrivalFrom = arrivalFrom
        self.arrivalTo = arrivalTo
    }

    enum CodingKeys: String, CodingKey {
        case arrivalFrom = "arrival_from"
        case arrivalTo = "arrival_to"
    }

    /// The row's new values, by column.
    public var values: [String: JSONValue] { ["arrival_from": .string(arrivalFrom), "arrival_to": .string(arrivalTo)] }
}

/// The columns a window starting at `time` ("09:00") on `date` for `lengthMin` sets.
public func windowColumns(_ date: String, _ time: String, _ lengthMin: Int, _ timeZone: String) throws
    -> WindowColumns
{
    let from = try zonedTimeToIso(date, time, timeZone)
    return WindowColumns(arrivalFrom: from, arrivalTo: try isoPlusMinutes(from, lengthMin))
}

/// The same window's clock times on another day, or nil without one (TypeScript: nulls).
public func windowOnDate(_ job: some ArrivalFields, _ date: String, _ timeZone: String) throws -> WindowColumns? {
    guard let w = try windowMinutes(job, timeZone) else { return nil }
    return WindowColumns(
        arrivalFrom: try zonedMinutesToIso(date, w.fromMin, timeZone),
        arrivalTo: try zonedMinutesToIso(date, w.toMin, timeZone))
}

/// Where a job's window starts, as a time field holds it ("09:00"), or nil without one.
public func windowStartClock(_ job: some ArrivalFields, _ timeZone: String) throws -> String? {
    try windowMinutes(job, timeZone).map { minutesToClock($0.fromMin) }
}

/// A window's length in minutes (for the Length control), or nil without one.
public func windowLength(_ job: some ArrivalFields) -> Int? {
    guard present(job.arrivalFrom), present(job.arrivalTo) else { return nil }
    let m = ECMA.round(((ECMA.parseDate(job.arrivalTo!) ?? .nan) - (ECMA.parseDate(job.arrivalFrom!) ?? .nan)) / 60_000)
    return m > 0 ? Int(m) : nil
}

/// "9:00–11:00 AM", "11:30 AM–1:30 PM": a window, the AM or PM once when both ends share it.
public func windowLabel(_ fromMin: Int, _ toMin: Int) -> String {
    let a = minutesLabel(fromMin)
    let b = minutesLabel(toMin)
    return a.suffix(2) == b.suffix(2) ? "\(a.dropLast(3))–\(b)" : "\(a)–\(b)"
}

/// "9:00–11:00 AM": a window's label.
public func windowLabel(_ w: WindowMinutes) -> String { windowLabel(w.fromMin, w.toMin) }

/// The time a schedule tile, Today card or job row shows: the window when the job has one
/// (window first: owner, 2026-12-17), else its planned time ("9:00 AM"), or nil without a time.
public func stopTimeLabel(_ job: some ArrivalFields, _ timeZone: String) throws -> String? {
    if let w = try windowMinutes(job, timeZone) { return windowLabel(w) }
    return present(job.scheduledStart) ? minutesLabel(try localMinutes(job.scheduledStart!, timeZone)) : nil
}

/// The job page's line for a job with a window: "Arrive 9:00–11:00 AM · planned 9:40 AM", or
/// nil without one (the page shows its time as before).
public func windowSummary(_ job: some ArrivalFields, _ timeZone: String) throws -> String? {
    guard let w = try windowMinutes(job, timeZone) else { return nil }
    let planned =
        present(job.scheduledStart) ? " · planned \(minutesLabel(try localMinutes(job.scheduledStart!, timeZone)))" : ""
    return "Arrive \(windowLabel(w))\(planned)"
}

/// When a job is, for its page, Jobs rows and notifications: formatSchedule with the window in
/// place of the time ("9:00–11:00 AM" today, "Tue, Oct 14, 9:00–11:00 AM" otherwise).
public func jobScheduleLabel(_ job: some ArrivalFields, _ now: Date, _ timeZone: String) throws -> String {
    let when = try formatSchedule(job.scheduledStart, now, timeZone)
    guard let w = try windowMinutes(job, timeZone), present(job.scheduledStart) else { return when }
    // formatSchedule is "<time>" today, else "<day>, <time>".
    guard let comma = when.range(of: ", ", options: .backwards) else { return windowLabel(w) }
    return "\(when[..<comma.lowerBound]), \(windowLabel(w))"
}

/// "Planned 9:40 AM", under a window, or nil for a job without one.
public func plannedLabel(_ job: some ArrivalFields, _ timeZone: String) throws -> String? {
    guard hasWindow(job), present(job.scheduledStart) else { return nil }
    return "Planned \(minutesLabel(try localMinutes(job.scheduledStart!, timeZone)))"
}

/// A window to save from the Arrival sheet: it starts at `time` ("09:00") and lasts `lengthMin`.
public struct ArrivalPick: Codable, Equatable, Sendable {
    public var time: String
    public var lengthMin: Int

    public init(time: String, lengthMin: Int) {
        self.time = time
        self.lengthMin = lengthMin
    }
}

/// What saving Arrival changes on a scheduled job (the apps' Arrival sheet): the window starting at
/// `window.time` for `window.lengthMin` on the job's own day, or none (`window` nil). A planned
/// arrival outside the new window moves to its start, keeping the job's length. Nil when the job
/// has no day yet, or nothing changes.
public func arrivalChange(_ job: some ArrivalFields, _ window: ArrivalPick?, _ timeZone: String) throws
    -> JobChange?
{
    guard present(job.scheduledStart), let scheduled = job.scheduledStart else { return nil }
    guard let window else {
        return hasWindow(job) ? JobChange(id: job.id, arrivalFrom: .some(nil), arrivalTo: .some(nil)) : nil
    }
    guard let start = ECMA.parseDate(scheduled) else { throw DateRuleError.invalidTimeValue }
    let date = try localDate(Date(timeIntervalSince1970: start / 1000), timeZone)
    let cols = try windowColumns(date, window.time, window.lengthMin, timeZone)
    var change = JobChange(id: job.id, arrivalFrom: .some(cols.arrivalFrom), arrivalTo: .some(cols.arrivalTo))
    let from = ECMA.parseDate(cols.arrivalFrom) ?? .nan
    let to = ECMA.parseDate(cols.arrivalTo) ?? .nan
    var moved = false
    if start < from || start > to {
        let end = present(job.scheduledEnd) ? ECMA.parseDate(job.scheduledEnd!) ?? .nan : start
        let length = end - start
        change.scheduledStart = .some(cols.arrivalFrom)
        change.scheduledEnd = .some(try ECMA.isoString(from + (length > 0 ? length : 60 * 60_000)))
        moved = true
    }
    let same =
        hasWindow(job) && ECMA.parseDate(job.arrivalFrom!) == from && ECMA.parseDate(job.arrivalTo!) == to && !moved
    return same ? nil : change
}

/// Arrival's words on every platform (`ARRIVAL_WORDS`; owner, 2026-12-17).
public enum ArrivalWords {
    public static let label = "Arrival"
    public static let exact = "Exact Time"
    public static let window = "Window"
    public static let length = "Length"
    public static let start = "Window Starts"
    /// Under the controls when Window is picked before a start time.
    public static let pickStart = "Pick a start time."

    /// Under the controls.
    public static func help(_ window: WindowMinutes?) -> String {
        guard let window else { return "The customer is told an exact time." }
        let told = "The customer is told \(windowLabel(window))."
        return "\(told) Optimize picks the arrival inside it, and the job stays on its day."
    }
}

extension JobChange {
    /// Sets the window's columns, or saves nulls for none (`Object.assign(change, windowOnDate(…))`).
    public mutating func setWindow(_ cols: WindowColumns?) {
        arrivalFrom = .some(cols?.arrivalFrom)
        arrivalTo = .some(cols?.arrivalTo)
    }
}
