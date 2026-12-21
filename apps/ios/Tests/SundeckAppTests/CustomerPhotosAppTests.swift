import Foundation
import SundeckCore
import SundeckSync
import Testing

@testable import SundeckApp

/// A customer's photos on the phone (owner, 2026-12-21): the server has every job's; the phone adds
/// its own, such as one still waiting to upload. Same cases as apps/mobile/test/customer-photos.test.ts.
@Suite @MainActor struct CustomerPhotosAppTests {
    private func bench() throws -> (CaptureBench, customer: String, job: String) {
        let b = try CaptureBench()
        let store = b.sync.store
        let customer = try store.insert("customer", companyId: "c1", ["name": "Maria"])
        let other = try store.insert("customer", companyId: "c1", ["name": "Sam"])
        func job(_ owner: String, _ status: JSONValue) throws -> String {
            let pool = try store.insert("property", companyId: "c1", ["customer_id": .string(owner)])
            return try store.insert(
                "job", companyId: "c1",
                ["property_id": .string(pool), "number": 1042, "type": "repair", "status": status])
        }
        func shoot(_ job: String, _ kind: MediaKind, _ mime: String) throws {
            let (file, _) = try b.capture(kind, mime: mime, at: "2026-12-03T17:00:00.000Z")
            try MediaWrites.saveCapture(b.sync, companyId: "c1", target: MediaTarget(jobId: job), file, at: nil)
        }
        let mine = try job(customer, "done")
        try shoot(mine, .photo, "image/jpeg")
        try shoot(mine, .video, "video/mp4")
        try shoot(try job(customer, "quote"), .photo, "image/jpeg")
        try shoot(try job(other, "done"), .photo, "image/jpeg")
        return (b, customer, mine)
    }

    @Test func onlyPhotosFromTheirJobs() throws {
        let (b, customer, job) = try bench()
        let photos = phoneCustomerPhotos(b.sync.store, companyId: "c1", customerId: customer)
        #expect(photos.count == 1)
        #expect(photos.first?.jobId == job && photos.first?.job == "Job #1042 · Repair")
        #expect(photos.first?.takenAt == "2026-12-03T17:00:00.000Z")
    }

    @Test func theServersOlderPhotosJoinThePhones() {
        func photo(_ id: String, _ caption: String?, _ url: String?) -> CustomerPhoto {
            CustomerPhoto(
                id: id, jobId: "j", jobNumber: 1, jobType: .repair, takenAt: "2026-12-03T17:00:00Z", caption: caption,
                url: url)
        }
        let phone = [photo("a", "New", nil), photo("w", nil, nil)]
        let merged = mergeCustomerPhotos(phone: phone, server: [photo("a", "Old", "x/a"), photo("z", nil, "x/z")])
        #expect(merged == [photo("a", "New", "x/a"), photo("z", nil, "x/z"), photo("w", nil, nil)])
        #expect(mergeCustomerPhotos(phone: phone, server: nil) == phone)
    }
}
