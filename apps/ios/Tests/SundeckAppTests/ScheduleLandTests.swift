import Foundation
import SundeckCore
import SundeckSync
import Testing

@testable import SundeckApp

/// A stop dropped on another day lands there at once, with its new time, before the board is read
/// back from the phone's database (owner, 2026-11-30: "drop it in the place smoothly and let that
/// calculate in the background").
@Suite struct ScheduleLandTests {
    func job(_ id: String, tech: String?, start: String?, second: String? = nil) -> ScheduleJob {
        var row: Row = ["id": .string(id), "type": "repair", "status": "scheduled"]
        if let tech { row["assigned_user_id"] = .string(tech) }
        if let start { row["scheduled_start"] = .string(start) }
        if let second { row["second_tech_id"] = .string(second) }
        return ScheduleJob(JobView(id: id, job: row, property: ["id": .string("p-\(id)")], customer: nil))
    }

    func route(_ tech: String, _ date: String, _ jobs: [ScheduleJob]) throws -> DayRoute {
        let summary = try JSONDecoder().decode(
            DaySummary.self,
            from: Data(#"{"legs":[],"short":[],"driveMin":0,"overtimeMin":0,"unlocated":0}"#.utf8))
        return DayRoute(techId: tech, techName: tech, date: date, jobs: jobs, summary: summary)
    }

    @Test func aStopDroppedOnAnotherDayLandsInPlaceWithItsNewTime() throws {
        let a = job("a", tech: "t1", start: "2026-12-01T15:00:00Z")
        let b = job("b", tech: "t1", start: "2026-12-01T17:00:00Z")
        let c = job("c", tech: "t2", start: "2026-12-02T15:00:00Z")
        let d = job("d", tech: "t2", start: "2026-12-02T17:00:00Z")
        var routes = [
            "t1|2026-12-01": try route("t1", "2026-12-01", [a, b]),
            "t2|2026-12-02": try route("t2", "2026-12-02", [c, d]),
        ]
        var tray: [ScheduleJob] = []
        let updates = [
            JobUpdate(
                id: "a",
                values: ["scheduled_start": "2026-12-02T16:10:00Z", "assigned_user_id": "t2", "route_order": 2]),
            JobUpdate(id: "d", values: ["scheduled_start": "2026-12-02T18:00:00Z"]),
        ]
        let changed = ScheduleReorder.land(
            "a", to: "t2|2026-12-02", at: 1, updates: updates, routes: &routes, tray: &tray)
        #expect(changed == ["t1|2026-12-01", "t2|2026-12-02"])
        #expect(routes["t1|2026-12-01"]?.jobs.map(\.id) == ["b"])
        let day = try #require(routes["t2|2026-12-02"]?.jobs)
        #expect(day.map(\.id) == ["c", "a", "d"])
        #expect(day[1].scheduledStart == "2026-12-02T16:10:00Z")
        #expect(day[1].assignedUserId == "t2")
        #expect(day[1].routeOrder == 2)
        // A stop the move pushed later shows its new time too.
        #expect(day[2].scheduledStart == "2026-12-02T18:00:00Z")
    }

    @Test func needsATimeTakesItFirstAndADayOffTheBoardWaitsForTheReadBack() throws {
        let a = job("a", tech: "t1", start: "2026-12-01T15:00:00Z")
        var routes = ["t1|2026-12-01": try route("t1", "2026-12-01", [a])]
        var tray = [job("w", tech: nil, start: nil)]
        let off = [JobUpdate(id: "a", values: ["scheduled_start": .null, "route_order": .null])]
        #expect(ScheduleReorder.land("a", to: nil, at: 0, updates: off, routes: &routes, tray: &tray) != nil)
        #expect(tray.map(\.id) == ["a", "w"])
        #expect(tray[0].scheduledStart == nil)
        #expect(routes["t1|2026-12-01"]?.jobs.isEmpty == true)
        // A day the board doesn't show: nothing changes here.
        #expect(ScheduleReorder.land("w", to: "t1|2026-12-09", at: 0, updates: [], routes: &routes, tray: &tray) == nil)
        #expect(tray.map(\.id) == ["a", "w"])
    }

    @Test func aSharedStopStaysOnItsSecondTechsDay() throws {
        let a = job("a", tech: "t1", start: "2026-12-01T15:00:00Z", second: "t2")
        var routes = [
            "t1|2026-12-01": try route("t1", "2026-12-01", [a]),
            "t2|2026-12-01": try route("t2", "2026-12-01", [a]),
            "t3|2026-12-01": try route("t3", "2026-12-01", []),
        ]
        var tray: [ScheduleJob] = []
        _ = ScheduleReorder.land("a", to: "t3|2026-12-01", at: nil, updates: [], routes: &routes, tray: &tray)
        #expect(routes["t1|2026-12-01"]?.jobs.isEmpty == true)
        #expect(routes["t2|2026-12-01"]?.jobs.map(\.id) == ["a"])
        #expect(routes["t3|2026-12-01"]?.jobs.map(\.id) == ["a"])
    }
}
