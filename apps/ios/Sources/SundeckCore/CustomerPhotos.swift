import Foundation

// A customer's page shows every photo from their jobs (owner, 2026-12-21): newest first, under the
// day it was taken and the job it's from. Port of packages/core/src/customer-photos.ts.

public enum CustomerPhotosText {
    public static let title = "Photos"
    public static let empty = "No photos yet"
    /// The server can't be reached: only recent jobs' photos are on the phone.
    public static let offline = "Older photos show when there’s a signal."
    public static let openJob = "Open Job"
    /// How many show before Show All.
    public static let first = 12

    /// "Show All 48 Photos".
    public static func showAll(_ count: Int) -> String { "Show All \(count) Photos" }
}

public struct CustomerPhoto: Codable, Equatable, Identifiable, Sendable {
    public var id: String
    public var jobId: String
    public var jobNumber: Int?
    public var jobType: JobType
    /// When it was taken (captured_at, else when it was saved).
    public var takenAt: String
    public var caption: String?
    public var width: Double?
    public var height: Double?
    public var markup: JSONValue?
    /// A link to the file that works for an hour, or nil when it couldn't be made.
    public var url: String?

    enum CodingKeys: String, CodingKey {
        case id, caption, width, height, markup, url
        case jobId = "job_id"
        case jobNumber = "job_number"
        case jobType = "job_type"
        case takenAt = "taken_at"
    }

    public init(
        id: String, jobId: String, jobNumber: Int?, jobType: JobType, takenAt: String, caption: String? = nil,
        width: Double? = nil, height: Double? = nil, markup: JSONValue? = nil, url: String? = nil
    ) {
        self.id = id
        self.jobId = jobId
        self.jobNumber = jobNumber
        self.jobType = jobType
        self.takenAt = takenAt
        self.caption = caption
        self.width = width
        self.height = height
        self.markup = markup
        self.url = url
    }

    /// "Job #1042 · Leak detection".
    public var job: String { "\(jobNumber.map { "Job #\($0)" } ?? "New job") · \(jobType.label)" }
}

public struct CustomerPhotoGroup: Codable, Equatable, Identifiable, Sendable {
    /// The day and the job, unique on the page.
    public var key: String
    /// "Dec 3, 2026", in the shop's time zone.
    public var date: String
    /// "Job #1042 · Leak detection".
    public var job: String
    public var jobId: String
    public var photoIds: [String]

    public var id: String { key }

    enum CodingKeys: String, CodingKey {
        case key, date, job
        case jobId = "job_id"
        case photoIds = "photo_ids"
    }
}

/// The day it was taken, always with its year: "Dec 3, 2026".
public func customerPhotoDate(_ takenAt: String, timeZone: String) throws -> String {
    guard let ms = ECMA.parseDate(takenAt) else { throw DateRuleError.invalidTimeValue }
    let wall = ECMA.wallClock(ms, try ECMA.zone(timeZone))
    return "\(shortMonthNames[wall.month - 1]) \(wall.day), \(wall.year)"
}

/// Newest first, a group per day and job; only the newest `limit` photos when given.
public func customerPhotoGroups(_ photos: [CustomerPhoto], timeZone: String, limit: Int? = nil) throws
    -> [CustomerPhotoGroup]
{
    let timed = try photos.map { p -> (photo: CustomerPhoto, ms: Double) in
        guard let ms = ECMA.parseDate(p.takenAt) else { throw DateRuleError.invalidTimeValue }
        return (p, ms)
    }
    let newest = timed.sorted { a, b in
        a.ms == b.ms ? jsCompare(a.photo.id, b.photo.id) > 0 : a.ms > b.ms
    }
    var groups: [CustomerPhotoGroup] = []
    var index: [String: Int] = [:]
    for (p, ms) in newest.prefix(limit ?? newest.count) {
        let day = try localDate(Date(timeIntervalSince1970: ms / 1000), timeZone)
        let key = "\(day)|\(p.jobId)"
        if let i = index[key] {
            groups[i].photoIds.append(p.id)
        } else {
            index[key] = groups.count
            groups.append(
                CustomerPhotoGroup(
                    key: key, date: try customerPhotoDate(p.takenAt, timeZone: timeZone), job: p.job, jobId: p.jobId,
                    photoIds: [p.id]))
        }
    }
    return groups
}
