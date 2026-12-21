import Foundation
import SundeckCore
import SundeckSync

// A customer's photos (owner, 2026-12-21; website components/customer-photos.tsx, Android
// data/customerPhotos.ts). Phones keep only recent jobs, so the whole list comes from the website's
// GET /api/customers/{id}/photos; the phone's own photos show at once, and without a signal,
// including any still waiting to upload.

/// The customer's photos whose jobs are on this phone.
public func phoneCustomerPhotos(_ store: LocalStore, companyId: String, customerId: String) -> [CustomerPhoto] {
    let pools = Set(
        ((try? store.list("property", companyId: companyId)) ?? [])
            .filter { $0["customer_id"]?.string == customerId }.map(\.id))
    let jobs = ((try? store.list("job", companyId: companyId)) ?? [])
        .filter {
            pools.contains($0["property_id"]?.string ?? "") && !isQuoteJob(status: $0["status"]?.string ?? "")
        }
    return jobs.flatMap { job in
        decodeJobRows(store, "media", job.id, as: Media.self)
            .filter { $0.kind == .photo }
            .compactMap { m -> CustomerPhoto? in
                guard let at = m.capturedAt ?? m.createdAt else { return nil }
                return CustomerPhoto(
                    id: m.id, jobId: job.id, jobNumber: job["number"]?.number.map { Int($0) },
                    jobType: job["type"]?.string.flatMap(JobType.init(rawValue:)) ?? .detection, takenAt: at,
                    caption: m.caption, width: m.width, height: m.height, markup: m.markup)
            }
    }
}

/// The phone's photos and the server's as one list. The phone's caption and markup win (they may
/// not have synced yet), with the server's link to the file.
public func mergeCustomerPhotos(phone: [CustomerPhoto], server: [CustomerPhoto]?) -> [CustomerPhoto] {
    var merged = server ?? []
    var index = Dictionary(merged.enumerated().map { ($0.element.id, $0.offset) }, uniquingKeysWith: { a, _ in a })
    for var photo in phone {
        if let i = index[photo.id] {
            photo.url = merged[i].url
            merged[i] = photo
        } else {
            index[photo.id] = merged.count
            merged.append(photo)
        }
    }
    return merged
}

/// The server's list. Photos of a kind of job this version doesn't know are left out.
public func loadCustomerPhotos(_ api: WebAPI, customerId: String) async throws -> [CustomerPhoto] {
    let reply = try await api.get("api/customers/\(customerId)/photos")
    return (reply["photos"]?.array ?? []).compactMap { try? $0.decode(CustomerPhoto.self) }
}
