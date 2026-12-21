import Foundation
import SundeckCore
import Testing

/// customer-photos.ts: the photos on a customer's page, by day and job (owner, 2026-12-21).
@Suite struct CustomerPhotosTests {
    let module = "customer-photos"

    @Test func everyRuleIsChecked() {
        #expect(
            Fixtures.rules(module) == [
                "CUSTOMER_PHOTOS_TEXTS", "showAllPhotos", "customerPhotoDate", "customerPhotoGroups",
            ])
    }

    @Test func words() {
        checkRule(module, "CUSTOMER_PHOTOS_TEXTS") { _ -> [String: JSONValue] in
            [
                "CUSTOMER_PHOTOS_TITLE": .string(CustomerPhotosText.title),
                "CUSTOMER_PHOTOS_EMPTY": .string(CustomerPhotosText.empty),
                "CUSTOMER_PHOTOS_OFFLINE": .string(CustomerPhotosText.offline),
                "CUSTOMER_PHOTOS_OPEN_JOB": .string(CustomerPhotosText.openJob),
                "CUSTOMER_PHOTOS_FIRST": .number(Double(CustomerPhotosText.first)),
            ]
        }
        checkRule(module, "showAllPhotos") { c in CustomerPhotosText.showAll(try c.arg(0)) }
    }

    @Test func groups() {
        checkRule(module, "customerPhotoDate") { c in
            try customerPhotoDate(try c.arg(0), timeZone: try c.arg(1))
        }
        checkRule(module, "customerPhotoGroups") { c in
            try customerPhotoGroups(
                try c.arg(0, as: [CustomerPhoto].self), timeZone: try c.arg(1), limit: try c.arg(2, as: Int?.self))
        }
    }
}
