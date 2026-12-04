// Calendar access for Course Notes ("Plan with Calendar"), through EventKit.
// Usage:  calendar-helper status | request | events <startISO> <endISO> <limit> | create  (event JSON on stdin)
// Replies with one JSON object on stdout; errors go to stderr with a non-zero exit.
import EventKit
import Foundation

let store = EKEventStore()

func reply(_ value: Any) -> Never {
    let data = try! JSONSerialization.data(withJSONObject: value, options: [])
    FileHandle.standardOutput.write(data)
    exit(0)
}

func fail(_ message: String) -> Never {
    FileHandle.standardError.write(message.data(using: .utf8)!)
    exit(1)
}

func statusName() -> String {
    switch EKEventStore.authorizationStatus(for: .event) {
    case .notDetermined: return "not-determined"
    case .restricted: return "restricted"
    case .denied: return "denied"
    case .fullAccess: return "full-access"
    case .writeOnly: return "write-only"
    @unknown default: return "unknown"
    }
}

let iso: ISO8601DateFormatter = {
    let f = ISO8601DateFormatter()
    f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
    return f
}()
let isoPlain = ISO8601DateFormatter()

func parseDate(_ text: String) -> Date? {
    if let d = iso.date(from: text) ?? isoPlain.date(from: text) { return d }
    // Local date-time without an offset ("2026-12-03T09:30:00"), or a plain date.
    let local = DateFormatter()
    local.locale = Locale(identifier: "en_US_POSIX")
    local.timeZone = TimeZone.current
    for format in ["yyyy-MM-dd'T'HH:mm:ss", "yyyy-MM-dd'T'HH:mm", "yyyy-MM-dd"] {
        local.dateFormat = format
        if let d = local.date(from: text) { return d }
    }
    return nil
}

func dayString(_ date: Date) -> String {
    let f = DateFormatter()
    f.locale = Locale(identifier: "en_US_POSIX")
    f.timeZone = TimeZone.current
    f.dateFormat = "yyyy-MM-dd"
    return f.string(from: date)
}

func time(_ date: Date, allDay: Bool) -> [String: Any] {
    allDay ? ["kind": "date", "date": dayString(date)] : ["kind": "date-time", "dateTime": iso.string(from: date), "timeZone": NSNull()]
}

func timeFromJSON(_ value: Any?) -> (Date, Bool)? {
    guard let obj = value as? [String: Any], let kind = obj["kind"] as? String else { return nil }
    if kind == "date", let text = obj["date"] as? String, let d = parseDate(text) { return (d, true) }
    if let text = obj["dateTime"] as? String, let d = parseDate(text) { return (d, false) }
    return nil
}

let args = CommandLine.arguments.dropFirst()
switch args.first {
case "status":
    reply(["status": statusName()])

case "request":
    let done = DispatchSemaphore(value: 0)
    store.requestFullAccessToEvents { _, _ in done.signal() }
    done.wait()
    reply(["status": statusName()])

case "events":
    let rest = Array(args.dropFirst())
    guard rest.count >= 2, let start = parseDate(rest[0]), let end = parseDate(rest[1]) else { fail("events needs a start and an end") }
    let limit = rest.count > 2 ? Int(rest[2]) ?? 500 : 500
    guard statusName() == "full-access" else { fail("Calendar access hasn't been granted.") }
    let predicate = store.predicateForEvents(withStart: start, end: end, calendars: nil)
    let events = store.events(matching: predicate).sorted { $0.startDate < $1.startDate }.prefix(limit)
    reply(["events": events.map { e -> [String: Any] in
        [
            "id": e.eventIdentifier ?? UUID().uuidString,
            "title": e.title ?? "",
            "start": time(e.startDate, allDay: e.isAllDay),
            "end": time(e.endDate, allDay: e.isAllDay),
            "calendarTitle": e.calendar?.title ?? "",
        ]
    }])

case "create":
    let input = FileHandle.standardInput.readDataToEndOfFile()
    guard let obj = (try? JSONSerialization.jsonObject(with: input)) as? [String: Any],
          let (start, allDay) = timeFromJSON(obj["start"]), let (end, _) = timeFromJSON(obj["end"]) else { fail("create needs an event with a start and an end") }
    guard statusName() == "full-access" || statusName() == "write-only" else { fail("Calendar access hasn't been granted.") }
    guard let calendar = store.defaultCalendarForNewEvents else { fail("There's no default calendar for new events.") }
    let event = EKEvent(eventStore: store)
    event.calendar = calendar
    event.title = obj["title"] as? String ?? "Study session"
    event.notes = obj["notes"] as? String
    event.startDate = start
    event.endDate = end
    event.isAllDay = allDay
    do { try store.save(event, span: .thisEvent, commit: true) } catch { fail(error.localizedDescription) }
    reply(["id": event.eventIdentifier ?? ""])

default:
    fail("usage: calendar-helper status | request | events <start> <end> [limit] | create")
}
