import ExpoModulesCore
import Foundation
import UserNotifications
import EventKit
import CoreLocation
import CoreGraphics
import MapKit
import Contacts
#if canImport(UIKit)
import UIKit
#endif

struct StructuredLocationEntry: Record {
  @Field var eventId: String = ""
  @Field var title: String = ""
  @Field var latitude: Double = 0
  @Field var longitude: Double = 0
}

struct StrikeReminderInput: Record {
  @Field var existingId: String?
  @Field var calendarId: String = ""
  @Field var title: String = ""
  @Field var notes: String?
  @Field var url: String?
  @Field var dueDateMs: Double = 0
  @Field var timeZoneId: String?
  @Field var priority: Int = 1
  @Field var alarmRelativeOffsetsMinutes: [Int]?
}

struct CarRouteWaypointRecord: Record {
  @Field var latitude: Double = 0
  @Field var longitude: Double = 0
}

struct SavedCarRouteEvalInput: Record {
  @Field var id: String = ""
  @Field var name: String?
  @Field var distanceMeters: Double = 0
  @Field var waypoints: [CarRouteWaypointRecord] = []
}

private final class MapSuggestionCompleter: NSObject, MKLocalSearchCompleterDelegate {
  private var completer: MKLocalSearchCompleter?
  private let lock = NSLock()
  private var finished = false
  private var completions: [MKLocalSearchCompletion] = []
  private let semaphore = DispatchSemaphore(value: 0)

  func suggestSync(
    query: String,
    near coordinate: CLLocationCoordinate2D?,
    timeout: TimeInterval = 2.0
  ) -> [MKLocalSearchCompletion] {
    DispatchQueue.main.async {
      self.lock.lock()
      let alreadyDone = self.finished
      self.lock.unlock()
      guard !alreadyDone else { return }

      let comp = MKLocalSearchCompleter()
      comp.resultTypes = [.address, .pointOfInterest]
      if let coord = coordinate {
        comp.region = MKCoordinateRegion(
          center: coord,
          latitudinalMeters: 3000,
          longitudinalMeters: 3000
        )
      }
      comp.delegate = self
      self.completer = comp
      comp.queryFragment = query
    }

    let waitResult = self.semaphore.wait(timeout: .now() + timeout)
    self.lock.lock()
    if !self.finished {
      self.finished = true
    }
    let results = self.completions
    self.lock.unlock()

    if waitResult == .timedOut {
      DispatchQueue.main.async {
        self.completer?.delegate = nil
        self.completer?.cancel()
        self.completer = nil
      }
    }
    return results
  }

  func completerDidUpdateResults(_ completer: MKLocalSearchCompleter) {
    let results = completer.results
    guard !results.isEmpty else { return }
    self.finish(with: Array(results.prefix(5)), completer: completer)
  }

  func completer(_ completer: MKLocalSearchCompleter, didFailWithError error: Error) {
    self.finish(with: [], completer: completer)
  }

  private func finish(with results: [MKLocalSearchCompletion], completer: MKLocalSearchCompleter) {
    self.lock.lock()
    guard !self.finished else {
      self.lock.unlock()
      return
    }
    self.finished = true
    self.completions = results
    self.lock.unlock()

    completer.delegate = nil
    completer.cancel()
    self.completer = nil
    self.semaphore.signal()
  }
}

#if canImport(AlarmKit)
import AlarmKit
import AppIntents
import SwiftUI

@available(iOS 26.0, *)
struct StudICIAlarmMetadata: AlarmMetadata, Codable, Hashable, Sendable {
  var title: String
  var subtitle: String?
  var alarmTime: String

  init(title: String, subtitle: String? = nil, alarmTime: String) {
    self.title = title
    self.subtitle = subtitle
    self.alarmTime = alarmTime
  }
}

@available(iOS 26.0, *)
public struct StudICIAlarmStopIntent: LiveActivityIntent {
  public static var title: LocalizedStringResource = "Ferma sveglia StudICI"
  public static var openAppWhenRun: Bool = false

  @Parameter(title: "alarmID")
  public var alarmIdentifier: String

  public init() {
    self.alarmIdentifier = ""
  }

  public init(alarmIdentifier: String) {
    self.alarmIdentifier = alarmIdentifier
  }

  public func perform() async throws -> some IntentResult {
    return .result()
  }
}
#endif

public class StudICIAlarmsModule: Module {
  private let storageKey = "StudICIAlarms.scheduledIds"

  public func definition() -> ModuleDefinition {
    Name("StudICIAlarms")

    AsyncFunction("isAlarmKitSupported") { () -> Bool in
      #if canImport(AlarmKit)
      if #available(iOS 26.0, *) {
        return true
      }
      #endif
      return false
    }

    AsyncFunction("requestAuthorization") { () -> Bool in
      var granted = false

      #if canImport(AlarmKit)
      if #available(iOS 26.0, *) {
        do {
          let state = try await AlarmManager.shared.requestAuthorization()
          if state == .authorized {
            granted = true
          }
        } catch {
          print("StudICIAlarms: AlarmKit authorization error: \(error)")
        }
      }
      #endif

      do {
        let notifCenter = UNUserNotificationCenter.current()
        let notifGranted = try await notifCenter.requestAuthorization(options: [.alert, .sound, .badge])
        if notifGranted {
          granted = true
        }
      } catch {
        print("StudICIAlarms: Notification authorization error: \(error)")
      }

      return granted
    }

    AsyncFunction("cancelAllAlarms") { () -> [String: Any] in
      var cancelledCount = 0

      #if canImport(AlarmKit)
      if #available(iOS 26.0, *) {
        let savedIds = UserDefaults.standard.stringArray(forKey: self.storageKey) ?? []
        for idStr in savedIds {
          if let uuid = UUID(uuidString: idStr) {
            try? AlarmManager.shared.cancel(id: uuid)
            cancelledCount += 1
          }
        }
        if let allAlarms = try? AlarmManager.shared.alarms {
          for alarm in allAlarms {
            try? AlarmManager.shared.cancel(id: alarm.id)
            cancelledCount += 1
          }
        }
        UserDefaults.standard.removeObject(forKey: self.storageKey)
      }
      #endif

      let notifCenter = UNUserNotificationCenter.current()
      let ids = (1...7).map { "studici_alarm_weekday_\($0)" }
      notifCenter.removePendingNotificationRequests(withIdentifiers: ids)
      notifCenter.removeDeliveredNotifications(withIdentifiers: ids)

      return ["success": true, "cancelledCount": cancelledCount]
    }

    AsyncFunction("scheduleWeeklyAlarm") {
      (weekday: Int, hour: Int, minute: Int, title: String, subtitle: String, tintColorHex: String) -> [String: Any] in

      #if canImport(AlarmKit)
      if #available(iOS 26.0, *) {
        do {
          let id = UUID()
          let dismissIntent = StudICIAlarmStopIntent(alarmIdentifier: id.uuidString)
          let tintColor = self.colorFromHex(tintColorHex)
          let timeStr = String(format: "%02d:%02d", hour, minute)

          let metadata = StudICIAlarmMetadata(
            title: title,
            subtitle: subtitle,
            alarmTime: timeStr
          )

          let attributes = AlarmAttributes(
            presentation: AlarmPresentation(
              alert: AlarmPresentation.Alert(
                title: LocalizedStringResource(stringLiteral: title),
                stopButton: AlarmButton(
                  text: LocalizedStringResource(stringLiteral: "Ferma"),
                  textColor: .white,
                  systemImageName: "stop.circle.fill"
                )
              )
            ),
            metadata: metadata,
            tintColor: tintColor
          )

          let localeWeekdays = self.weekdayFromInt(weekday)
          let cadence: Alarm.Schedule.Relative.Recurrence =
            localeWeekdays.isEmpty ? .never : .weekly(localeWeekdays)

          let schedule = Alarm.Schedule.relative(
            .init(
              time: .init(hour: hour, minute: minute),
              repeats: cadence
            )
          )

          let configuration = AlarmManager.AlarmConfiguration(
            schedule: schedule,
            attributes: attributes,
            stopIntent: dismissIntent,
            secondaryIntent: dismissIntent,
            sound: .default
          )

          let alarm = try await AlarmManager.shared.schedule(id: id, configuration: configuration)
          var saved = UserDefaults.standard.stringArray(forKey: self.storageKey) ?? []
          saved.append(alarm.id.uuidString)
          UserDefaults.standard.set(saved, forKey: self.storageKey)

          return [
            "id": alarm.id.uuidString,
            "engine": "alarmkit"
          ]
        } catch {
          print("StudICIAlarms: AlarmKit schedule failed, falling back to UNUserNotificationCenter: \(error)")
        }
      }
      #endif

      // Fallback nativo su UNUserNotificationCenter con trigger ricorrente settimanale
      let notifId = "studici_alarm_weekday_\(weekday)"
      let content = UNMutableNotificationContent()
      content.title = title
      content.body = subtitle
      content.sound = .default
      if #available(iOS 15.0, *) {
        content.interruptionLevel = .timeSensitive
      }

      var dateComponents = DateComponents()
      dateComponents.weekday = weekday
      dateComponents.hour = hour
      dateComponents.minute = minute
      dateComponents.second = 0

      let trigger = UNCalendarNotificationTrigger(dateMatching: dateComponents, repeats: true)
      let request = UNNotificationRequest(identifier: notifId, content: content, trigger: trigger)
      try await UNUserNotificationCenter.current().add(request)

      return [
        "id": notifId,
        "engine": "usernotifications"
      ]
    }

    AsyncFunction("attachStructuredLocations") { (entries: [StructuredLocationEntry]) -> Int in
      let status = EKEventStore.authorizationStatus(for: .event)
      let authorized: Bool
      if #available(iOS 17.0, *) {
        authorized = (status == .fullAccess || status == .writeOnly)
      } else {
        authorized = (status == .authorized)
      }
      guard authorized, !entries.isEmpty else {
        return 0
      }

      self.sharedEventStore.refreshSourcesIfNecessary()

      // Pre-risolve una sola volta per ogni posizione univoca per rispettare i rate limit Apple Maps / CLGeocoder
      var mapItemCache: [String: MKMapItem] = [:]
      for entry in entries {
        let trimmedTitle = entry.title.trimmingCharacters(in: .whitespacesAndNewlines)
        let hasValidCoords = entry.latitude.isFinite
          && entry.longitude.isFinite
          && (entry.latitude != 0 || entry.longitude != 0)
          && abs(entry.latitude) <= 90
          && abs(entry.longitude) <= 180
        guard hasValidCoords || !trimmedTitle.isEmpty else { continue }

        let coordKey = hasValidCoords
          ? String(format: "%.4f,%.4f", entry.latitude, entry.longitude)
          : "none"
        let cacheKey = "\(trimmedTitle.lowercased())|\(coordKey)"
        if mapItemCache[cacheKey] != nil { continue }

        let targetCoord: CLLocationCoordinate2D? = hasValidCoords
          ? CLLocationCoordinate2D(latitude: entry.latitude, longitude: entry.longitude)
          : nil
        if let resolved = self.resolveMapItemSync(query: trimmedTitle, coordinate: targetCoord) {
          mapItemCache[cacheKey] = resolved
        }
      }

      var pendingEntries: [StructuredLocationEntry] = []
      var updated = 0

      func applyEntry(_ entry: StructuredLocationEntry) -> Bool {
        guard !entry.eventId.isEmpty,
              let event = self.findEvent(in: self.sharedEventStore, identifier: entry.eventId) else {
          return false
        }
        guard event.calendar.allowsContentModifications else {
          return true
        }

        let trimmedTitle = entry.title.trimmingCharacters(in: .whitespacesAndNewlines)
        let hasValidCoords = entry.latitude.isFinite
          && entry.longitude.isFinite
          && (entry.latitude != 0 || entry.longitude != 0)
          && abs(entry.latitude) <= 90
          && abs(entry.longitude) <= 180
        let coordKey = hasValidCoords
          ? String(format: "%.4f,%.4f", entry.latitude, entry.longitude)
          : "none"
        let cacheKey = "\(trimmedTitle.lowercased())|\(coordKey)"

        let locTitle = !trimmedTitle.isEmpty ? trimmedTitle : (event.location ?? "")
        let structured: EKStructuredLocation
        let finalLocationText: String

        if let mapItem = mapItemCache[cacheKey] {
          structured = EKStructuredLocation(mapItem: mapItem)
          if hasValidCoords && structured.geoLocation == nil {
            structured.geoLocation = CLLocation(latitude: entry.latitude, longitude: entry.longitude)
          }
          if structured.radius <= 0 {
            structured.radius = 100
          }
          if (structured.title?.trimmingCharacters(in: .whitespacesAndNewlines) ?? "").isEmpty,
             !locTitle.isEmpty {
            structured.title = locTitle
          }
          let formatted = self.formatDisplayLocation(
            mapItem: mapItem,
            fallbackTitle: locTitle,
            existingLocation: event.location
          )
          finalLocationText = formatted.isEmpty ? locTitle : formatted
        } else if hasValidCoords {
          let coord = CLLocationCoordinate2D(latitude: entry.latitude, longitude: entry.longitude)
          let fallbackItem = self.fallbackPostalMapItem(title: locTitle, coordinate: coord)
          structured = EKStructuredLocation(mapItem: fallbackItem)
          if structured.geoLocation == nil {
            structured.geoLocation = CLLocation(latitude: entry.latitude, longitude: entry.longitude)
          }
          if structured.radius <= 0 {
            structured.radius = 100
          }
          if (structured.title?.trimmingCharacters(in: .whitespacesAndNewlines) ?? "").isEmpty,
             !locTitle.isEmpty {
            structured.title = locTitle
          }
          finalLocationText = locTitle
        } else {
          return true
        }

        // Imposta prima event.location e poi structuredLocation affinche' EventKit mantenga la card mappa
        if !finalLocationText.isEmpty {
          event.location = finalLocationText
        }
        event.structuredLocation = structured

        let preferredSpan: EKSpan = event.hasRecurrenceRules ? .futureEvents : .thisEvent
        do {
          try self.sharedEventStore.save(event, span: preferredSpan, commit: true)
          updated += 1
        } catch {
          if preferredSpan == .futureEvents {
            do {
              try self.sharedEventStore.save(event, span: .thisEvent, commit: true)
              updated += 1
            } catch {
              print("StudICIAlarms: attachStructuredLocation save error for \(entry.eventId): \(error)")
            }
          } else {
            print("StudICIAlarms: attachStructuredLocation save error for \(entry.eventId): \(error)")
          }
        }
        return true
      }

      for entry in entries {
        if !applyEntry(entry) {
          pendingEntries.append(entry)
        }
      }

      if !pendingEntries.isEmpty {
        Thread.sleep(forTimeInterval: 0.2)
        self.sharedEventStore.refreshSourcesIfNecessary()
        var stillPending: [StructuredLocationEntry] = []
        for entry in pendingEntries {
          if !applyEntry(entry) {
            stillPending.append(entry)
          }
        }
        if !stillPending.isEmpty {
          Thread.sleep(forTimeInterval: 0.35)
          self.sharedEventStore.refreshSourcesIfNecessary()
          for entry in stillPending {
            _ = applyEntry(entry)
          }
        }
      }

      return updated
    }

    AsyncFunction("getFreshEventCalendars") { () -> [[String: Any]] in
      let status = EKEventStore.authorizationStatus(for: .event)
      let authorized: Bool
      if #available(iOS 17.0, *) {
        authorized = (status == .fullAccess)
      } else {
        authorized = (status == .authorized)
      }
      guard authorized else {
        return []
      }

      let eventStore = EKEventStore()
      eventStore.refreshSourcesIfNecessary()
      let calendars = eventStore.calendars(for: .event)

      return calendars.map { cal in
        let calSource: EKSource? = cal.source
        let calTitle: String? = cal.title
        var dict: [String: Any] = [
          "id": cal.calendarIdentifier,
          "title": calTitle ?? "",
          "allowsModifications": cal.allowsContentModifications,
          "source": [
            "id": calSource?.sourceIdentifier ?? "",
            "name": calSource?.title ?? "",
            "type": self.sourceTypeString(calSource?.sourceType)
          ]
        ]
        if let hex = self.hexStringFromCGColor(cal.cgColor) {
          dict["color"] = hex
        }
        return dict
      }
    }

    AsyncFunction("updateEventCalendarMetadata") { (calendarId: String, title: String?, colorHex: String?) -> Bool in
      let status = EKEventStore.authorizationStatus(for: .event)
      let authorized: Bool
      if #available(iOS 17.0, *) {
        authorized = (status == .fullAccess || status == .writeOnly)
      } else {
        authorized = (status == .authorized)
      }
      guard authorized,
            !calendarId.isEmpty else {
        return false
      }

      let eventStore = EKEventStore()
      eventStore.refreshSourcesIfNecessary()
      guard let cal = eventStore.calendar(withIdentifier: calendarId),
            cal.allowsContentModifications else {
        return false
      }

      var dirty = false
      if let rawTitle = title?.trimmingCharacters(in: .whitespacesAndNewlines),
         !rawTitle.isEmpty,
         cal.title != rawTitle {
        cal.title = rawTitle
        dirty = true
      }

      if let hex = colorHex,
         let newCGColor = self.cgColorFromHex(hex) {
        let currentHex = self.hexStringFromCGColor(cal.cgColor)?.lowercased()
        let nextHex = self.hexStringFromCGColor(newCGColor)?.lowercased()
        if currentHex != nextHex {
          cal.cgColor = newCGColor
          dirty = true
        }
      }

      guard dirty else {
        return true
      }

      do {
        try eventStore.saveCalendar(cal, commit: true)
        return true
      } catch {
        print("StudICIAlarms: updateEventCalendarMetadata save error for \(calendarId): \(error)")
        return false
      }
    }

    AsyncFunction("getStrikeReminders") { () -> [[String: Any]] in
      guard self.isRemindersAuthorized(requireFull: true) else {
        return []
      }
      let eventStore = EKEventStore()
      eventStore.refreshSourcesIfNecessary()
      let predicate = eventStore.predicateForReminders(in: nil)
      let sem = DispatchSemaphore(value: 0)
      var fetched: [EKReminder] = []
      eventStore.fetchReminders(matching: predicate) { reminders in
        if let reminders = reminders {
          fetched = reminders
        }
        sem.signal()
      }
      _ = sem.wait(timeout: .now() + 5.0)

      let gregorian = Calendar(identifier: .gregorian)
      return fetched.map { rem in
        var dueMs: Double = 0
        if let comps = rem.dueDateComponents {
          let cal = comps.calendar ?? gregorian
          if let dt = cal.date(from: comps) {
            dueMs = dt.timeIntervalSince1970 * 1000.0
          }
        }
        let offsets: [Int] = (rem.alarms ?? []).compactMap { alarm -> Int? in
          let relMins = Int((alarm.relativeOffset / 60.0).rounded())
          if relMins < 0 {
            return relMins
          }
          if let absDate = alarm.absoluteDate, dueMs > 0 {
            let diffMin = Int(((absDate.timeIntervalSince1970 - (dueMs / 1000.0)) / 60.0).rounded())
            if diffMin < -1 {
              return diffMin
            }
          }
          return nil
        }.sorted()

        return [
          "id": rem.calendarItemIdentifier,
          "calendarId": rem.calendar?.calendarIdentifier ?? "",
          "title": rem.title ?? "",
          "notes": rem.notes ?? "",
          "url": rem.url?.absoluteString ?? "",
          "completed": rem.isCompleted,
          "priority": rem.priority,
          "dueDateMs": dueMs,
          "alarmOffsetsMinutes": offsets,
        ]
      }
    }

    AsyncFunction("upsertStrikeReminder") { (input: StrikeReminderInput) -> String? in
      guard self.isRemindersAuthorized(requireFull: false) else {
        return nil
      }
      let eventStore = EKEventStore()
      eventStore.refreshSourcesIfNecessary()

      var targetCal: EKCalendar?
      if !input.calendarId.isEmpty,
         let byId = eventStore.calendar(withIdentifier: input.calendarId),
         byId.allowsContentModifications {
        targetCal = byId
      }
      if targetCal == nil {
        targetCal = eventStore.defaultCalendarForNewReminders()
      }
      guard let calendar = targetCal, calendar.allowsContentModifications else {
        return nil
      }

      let reminder: EKReminder
      if let existingId = input.existingId,
         !existingId.isEmpty,
         let existing = eventStore.calendarItem(withIdentifier: existingId) as? EKReminder {
        reminder = existing
      } else {
        reminder = EKReminder(eventStore: eventStore)
      }

      reminder.calendar = calendar
      reminder.title = input.title
      let trimmedNotes = input.notes?.trimmingCharacters(in: .whitespacesAndNewlines)
      reminder.notes = (trimmedNotes?.isEmpty == false) ? trimmedNotes : nil

      if let rawUrl = input.url?.trimmingCharacters(in: .whitespacesAndNewlines),
         !rawUrl.isEmpty,
         let parsedUrl = URL(string: rawUrl) {
        reminder.url = parsedUrl
      } else {
        reminder.url = nil
      }

      reminder.isCompleted = false
      reminder.priority = max(0, min(9, input.priority))

      let tz = input.timeZoneId.flatMap { TimeZone(identifier: $0) } ?? TimeZone.current
      var cal = Calendar(identifier: .gregorian)
      cal.timeZone = tz
      let dueDate = Date(timeIntervalSince1970: input.dueDateMs / 1000.0)
      // Promemoria SENZA ORARIO (tutto il giorno): solo era/anno/mese/giorno senza hour/minute/second
      var comps = cal.dateComponents(
        [.era, .year, .month, .day],
        from: dueDate
      )
      comps.calendar = cal
      comps.timeZone = tz
      reminder.startDateComponents = nil
      reminder.dueDateComponents = comps
      reminder.timeZone = tz

      // Configura gli allarmi anticipati con relativeOffset negativo (es. -1 giorno / -7 giorni)
      var newAlarms: [EKAlarm] = []
      if let offsets = input.alarmRelativeOffsetsMinutes {
        for offsetMin in offsets where offsetMin < 0 {
          newAlarms.append(EKAlarm(relativeOffset: TimeInterval(offsetMin * 60)))
        }
      }
      reminder.alarms = newAlarms.isEmpty ? nil : newAlarms

      do {
        try eventStore.save(reminder, commit: true)
        return reminder.calendarItemIdentifier
      } catch {
        print("StudICIAlarms: upsertStrikeReminder save error: \(error)")
        return nil
      }
    }

    AsyncFunction("deleteStrikeReminder") { (reminderId: String) -> Bool in
      guard self.isRemindersAuthorized(requireFull: false),
            !reminderId.isEmpty else {
        return false
      }
      let eventStore = EKEventStore()
      guard let reminder = eventStore.calendarItem(withIdentifier: reminderId) as? EKReminder else {
        return true
      }
      do {
        try eventStore.remove(reminder, commit: true)
        return true
      } catch {
        print("StudICIAlarms: deleteStrikeReminder error for \(reminderId): \(error)")
        return false
      }
    }

    AsyncFunction("getDrivingTrafficETA") { (
      originLat: Double,
      originLon: Double,
      destLat: Double,
      destLon: Double,
      departureDateMs: Double?
    ) -> [String: Any]? in
      let request = MKDirections.Request()
      let sourcePlacemark = MKPlacemark(
        coordinate: CLLocationCoordinate2D(latitude: originLat, longitude: originLon)
      )
      let destPlacemark = MKPlacemark(
        coordinate: CLLocationCoordinate2D(latitude: destLat, longitude: destLon)
      )
      request.source = MKMapItem(placemark: sourcePlacemark)
      request.destination = MKMapItem(placemark: destPlacemark)
      request.transportType = .automobile
      request.requestsAlternateRoutes = false

      var isLiveNow = true
      if let depMs = departureDateMs {
        let nowMs = Date().timeIntervalSince1970 * 1000.0
        // Se la partenza è nel futuro (> 3 minuti da adesso), passa departureDate per il profilo traffico storico Apple Maps;
        // altrimenti lascia nil per ottenere il traffico LIVE reale con incidenti e deviazioni in corso.
        if depMs > nowMs + 180_000.0 {
          request.departureDate = Date(timeIntervalSince1970: depMs / 1000.0)
          isLiveNow = false
        }
      }

      let semaphore = DispatchSemaphore(value: 0)
      let lock = NSLock()
      var finished = false
      var payload: [String: Any]? = nil

      let directions = MKDirections(request: request)
      directions.calculateETA { response, error in
        lock.lock()
        let alreadyDone = finished
        finished = true
        lock.unlock()
        guard !alreadyDone else { return }

        if let eta = response, eta.expectedTravelTime > 0 {
          payload = [
            "expectedTravelTimeSeconds": eta.expectedTravelTime,
            "distanceMeters": eta.distance,
            "isLive": isLiveNow
          ]
        } else if let err = error {
          print("StudICIAlarms: getDrivingTrafficETA error: \(err.localizedDescription)")
        }
        semaphore.signal()
      }

      if semaphore.wait(timeout: .now() + 5.0) == .timedOut {
        lock.lock()
        let alreadyDone = finished
        finished = true
        lock.unlock()
        if !alreadyDone {
          directions.cancel()
        }
        return nil
      }

      return payload
    }

    AsyncFunction("discoverBaseDrivingRoutes") { (
      originLat: Double,
      originLon: Double,
      destLat: Double,
      destLon: Double,
      nightDepartureDateMs: Double
    ) async -> [[String: Any]] in
      let originCoord = CLLocationCoordinate2D(latitude: originLat, longitude: originLon)
      let destCoord = CLLocationCoordinate2D(latitude: destLat, longitude: destLon)
      let nightDate = Date(timeIntervalSince1970: nightDepartureDateMs / 1000.0)

      async let outboundTask = self.calculateAutomobileRoutes(
        source: originCoord,
        dest: destCoord,
        departureDate: nightDate,
        alternates: true
      )
      async let returnTask = self.calculateAutomobileRoutes(
        source: destCoord,
        dest: originCoord,
        departureDate: nightDate,
        alternates: true
      )

      let outboundRoutes = await outboundTask
      let returnRoutes = await returnTask
      guard !outboundRoutes.isEmpty else { return [] }

      var uniqueOutbound: [MKRoute] = []
      for cand in outboundRoutes where cand.distance > 0 && cand.expectedTravelTime > 0 {
        let candMid = self.samplePolylineAtFraction(cand.polyline, fraction: 0.5)
        let isDuplicate = uniqueOutbound.contains { existing in
          let sameDist = abs(existing.distance - cand.distance) < 160.0
          let sameName = existing.name.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
            == cand.name.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
          if sameDist && sameName { return true }
          if let mid = candMid {
            let distToExisting = self.minDistanceMetersToPolyline(coord: mid, polyline: existing.polyline)
            if sameDist && distToExisting < 120.0 { return true }
          }
          return false
        }
        if !isDuplicate {
          uniqueOutbound.append(cand)
        }
      }

      var usedNamesCount: [String: Int] = [:]
      for r in uniqueOutbound {
        let baseName = self.cleanPrimaryRouteName(r)
        usedNamesCount[baseName.lowercased(), default: 0] += 1
      }

      var results: [[String: Any]] = []
      for (idx, route) in uniqueOutbound.enumerated() {
        let primaryName = self.cleanPrimaryRouteName(route)
        let secondaryRoads = self.extractSecondaryRoadNames(from: route, excluding: primaryName)
        let roadsDetail = secondaryRoads.joined(separator: " • ")

        let displayName: String
        if (usedNamesCount[primaryName.lowercased()] ?? 0) > 1, let firstSec = secondaryRoads.first {
          displayName = "\(primaryName) • \(firstSec)"
        } else {
          displayName = primaryName
        }

        let otherOutbound = uniqueOutbound.enumerated().compactMap { $0.offset == idx ? nil : $0.element }
        let waypoints = self.extractStrategicWaypoints(from: route, otherRoutes: otherOutbound)
        let wpDicts: [[String: Double]] = waypoints.map {
          ["latitude": $0.latitude, "longitude": $0.longitude]
        }

        // Usa direttamente expectedTravelTime del percorso intero restituito da MKDirections alle 03:00
        // (identico ad Apple Maps, senza introdurre overhead artificiale da spezzettamento waypoint).
        let resolvedBaseTimeSec = route.expectedTravelTime

        let slug = displayName
          .lowercased()
          .components(separatedBy: CharacterSet.alphanumerics.inverted)
          .filter { !$0.isEmpty }
          .joined(separator: "_")
        let distBucket = Int(round(route.distance / 100.0))
        let routeId = "mk_\(idx)_\(slug.isEmpty ? "strada" : slug)_\(distBucket)"

        let polyCoords = self.samplePolylineCoordinates(route.polyline, maxPoints: 260).map {
          ["latitude": $0.latitude, "longitude": $0.longitude]
        }

        var item: [String: Any] = [
          "id": routeId,
          "name": displayName,
          "roadsDetail": roadsDetail,
          "distanceMeters": route.distance,
          "baseTravelTimeSeconds": resolvedBaseTimeSec,
          "waypoints": wpDicts,
          "polylineCoords": polyCoords
        ]

        if let matchedReturn = self.findMatchingReverseRoute(outbound: route, returnCandidates: returnRoutes) {
          let otherReturns = returnRoutes.filter { $0 !== matchedReturn }
          let retCoords = self.extractStrategicWaypoints(from: matchedReturn, otherRoutes: otherReturns)
          let retWps = retCoords.map {
            ["latitude": $0.latitude, "longitude": $0.longitude]
          }
          let resolvedRetBaseSec = matchedReturn.expectedTravelTime
          item["returnDistanceMeters"] = matchedReturn.distance
          item["returnBaseTravelTimeSeconds"] = resolvedRetBaseSec
          item["returnWaypoints"] = retWps
        }

        results.append(item)
      }

      return results
    }

    AsyncFunction("evaluateSavedRoutesTraffic") { (
      originLat: Double,
      originLon: Double,
      destLat: Double,
      destLon: Double,
      routes: [SavedCarRouteEvalInput],
      departureDateMs: Double?
    ) async -> [[String: Any]] in
      guard !routes.isEmpty else { return [] }
      let originCoord = CLLocationCoordinate2D(latitude: originLat, longitude: originLon)
      let destCoord = CLLocationCoordinate2D(latitude: destLat, longitude: destLon)

      var depDate: Date? = nil
      if let ms = departureDateMs {
        let nowSec = Date().timeIntervalSince1970
        let targetSec = ms / 1000.0
        // Finestra Live allineata al lato TS (-5 min .. +30 min): usa traffico Live immediato (depDate = nil)
        if targetSec > nowSec + 1800.0 {
          depDate = Date(timeIntervalSince1970: targetSec)
        } else if targetSec < nowSec - 300.0 {
          var shifted = targetSec
          while shifted <= nowSec + 60.0 {
            shifted += 7.0 * 86400.0
          }
          depDate = Date(timeIntervalSince1970: shifted)
        }
      }

      // 1. Prima chiamata diretta A -> B con MKDirections.calculate(alternates: true), identica ad Apple Maps.
      //    I percorsi salvati che corrispondono direttamente a una rotta restituita da Apple Maps usano
      //    il suo expectedTravelTime esatto (zero overhead da spezzettamento waypoint).
      let freshRoutes = await self.calculateAutomobileRoutes(
        source: originCoord,
        dest: destCoord,
        departureDate: depDate,
        alternates: true
      )

      var usedFreshIndices = Set<Int>()
      var evaluated: [[String: Any]] = []

      for saved in routes where saved.distanceMeters > 0 {
        if let matched = self.findMatchingFreshRoute(
          for: saved,
          in: freshRoutes,
          usedIndices: usedFreshIndices
        ) {
          usedFreshIndices.insert(matched.index)
          evaluated.append([
            "id": saved.id,
            "expectedTravelTimeSeconds": matched.route.expectedTravelTime,
            "matchedDistanceMeters": matched.route.distance,
            "usedWaypointsFallback": false
          ])
          continue
        }

        // 2. Fallback waypoint-locked solo per percorsi alternativi non restituiti nella top-N di freshRoutes
        var chain: [CLLocationCoordinate2D] = [originCoord]
        for wp in saved.waypoints {
          chain.append(CLLocationCoordinate2D(latitude: wp.latitude, longitude: wp.longitude))
        }
        chain.append(destCoord)

        let maxTolerance = max(450.0, saved.distanceMeters * 0.07)

        if let lockedEta = await self.calculateWaypointLockedETA(chain: chain, departureDate: depDate),
           abs(lockedEta.totalDistance - saved.distanceMeters) <= maxTolerance {
          evaluated.append([
            "id": saved.id,
            "expectedTravelTimeSeconds": lockedEta.totalTime,
            "matchedDistanceMeters": lockedEta.totalDistance,
            "usedWaypointsFallback": !saved.waypoints.isEmpty
          ])
          continue
        }

        if let forcedRoute = await self.calculateWaypointLockedRoute(chain: chain, departureDate: depDate),
           abs(forcedRoute.totalDistance - saved.distanceMeters) <= maxTolerance {
          evaluated.append([
            "id": saved.id,
            "expectedTravelTimeSeconds": forcedRoute.totalTime,
            "matchedDistanceMeters": forcedRoute.totalDistance,
            "usedWaypointsFallback": true
          ])
          continue
        }

        // 3. Ultimo fallback diretto singolo (se c'è un solo percorso salvato e calculate() ha fallito)
        if routes.count == 1,
           let directEta = await self.calculateSingleETA(
             source: originCoord,
             dest: destCoord,
             departureDate: depDate
           ) {
          evaluated.append([
            "id": saved.id,
            "expectedTravelTimeSeconds": directEta.travelTime,
            "matchedDistanceMeters": directEta.distance,
            "usedWaypointsFallback": false
          ])
        }
      }

      return evaluated
    }

    AsyncFunction("presentCalendarDatePicker") { (
      selectedDateMs: Double,
      allowedWeekdays: [Int],
      accentColorHex: String,
      title: String?
    ) async -> String? in
      #if canImport(UIKit)
      if #available(iOS 16.0, *) {
        return await withCheckedContinuation { continuation in
          DispatchQueue.main.async {
            guard let presenter = Self.findTopMostViewController() else {
              continuation.resume(returning: nil)
              return
            }

            let initialDate = Date(timeIntervalSince1970: selectedDateMs / 1000.0)
            let popover = RestrictedCalendarSheetController(
              initialDate: initialDate,
              allowedWeekdays: Set(allowedWeekdays),
              accentColor: Self.uiColorFromHex(accentColorHex)
            ) { selectedIso in
              continuation.resume(returning: selectedIso)
            }
            popover.modalPresentationStyle = .overFullScreen
            popover.modalTransitionStyle = .crossDissolve
            presenter.present(popover, animated: false)
          }
        }
      }
      #endif
      return nil
    }
  }

  private func isRemindersAuthorized(requireFull: Bool) -> Bool {
    let status = EKEventStore.authorizationStatus(for: .reminder)
    if #available(iOS 17.0, *) {
      if requireFull {
        return status == .fullAccess
      }
      return status == .fullAccess || status == .writeOnly
    } else {
      return status == .authorized
    }
  }

  private let sharedEventStore = EKEventStore()

  private func findEvent(in store: EKEventStore, identifier: String) -> EKEvent? {
    if let item = store.calendarItem(withIdentifier: identifier) as? EKEvent {
      return item
    }
    if let ev = store.event(withIdentifier: identifier) {
      return ev
    }
    return nil
  }

  private func resolveMapItemSync(query: String, coordinate: CLLocationCoordinate2D?) -> MKMapItem? {
    let trimmed = query.trimmingCharacters(in: .whitespacesAndNewlines)
    var queries: [String] = []
    if !trimmed.isEmpty {
      let parts = trimmed
        .split(separator: ",")
        .map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }
        .filter { !$0.isEmpty }
      if parts.count >= 3 {
        let poiName = parts[0]
        let addressOnly = parts.dropFirst().joined(separator: ", ")
        let lowerPoi = poiName.lowercased()
        let isNamedPlace = lowerPoi.contains("stazione")
          || lowerPoi.contains("sapienza")
          || lowerPoi.contains("universit")
          || lowerPoi.contains("facolt")
          || lowerPoi.contains("edificio")
          || lowerPoi.contains("polo")
          || lowerPoi.contains("palazzo")
        if isNamedPlace {
          queries = [poiName, trimmed, addressOnly]
        } else {
          queries = [trimmed, addressOnly, poiName]
        }
      } else {
        queries = [trimmed]
      }
      var deduplicated: [String] = []
      for q in queries where !q.isEmpty && !deduplicated.contains(q) {
        deduplicated.append(q)
      }
      queries = deduplicated
    }

    // 1. Suggerimenti ufficiali Apple Maps (MKLocalSearchCompleter + MKLocalSearch.Request(completion:))
    for candidate in queries {
      let suggestions = MapSuggestionCompleter().suggestSync(query: candidate, near: coordinate)
      for suggestion in suggestions.prefix(3) {
        let req = MKLocalSearch.Request(completion: suggestion)
        if let item = self.executeLocalSearchSync(request: req, near: coordinate) {
          return item
        }
      }
    }

    // 2. Fallback ricerca testuale diretta MKLocalSearch
    for candidate in queries {
      if let item = self.localSearchSync(query: candidate, near: coordinate) {
        return item
      }
    }

    // 3. Fallback CLGeocoder reverse/forward
    return self.geocoderMapItemSync(query: trimmed, coordinate: coordinate)
  }

  private func localSearchSync(query: String, near coordinate: CLLocationCoordinate2D?) -> MKMapItem? {
    let trimmed = query.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !trimmed.isEmpty else { return nil }

    let request = MKLocalSearch.Request()
    request.naturalLanguageQuery = trimmed
    if let coord = coordinate {
      request.region = MKCoordinateRegion(
        center: coord,
        latitudinalMeters: 3000,
        longitudinalMeters: 3000
      )
    }
    return self.executeLocalSearchSync(request: request, near: coordinate)
  }

  private func executeLocalSearchSync(
    request: MKLocalSearch.Request,
    near coordinate: CLLocationCoordinate2D?
  ) -> MKMapItem? {
    let semaphore = DispatchSemaphore(value: 0)
    let lock = NSLock()
    var finished = false
    var foundItem: MKMapItem?

    let search = MKLocalSearch(request: request)
    search.start { response, _ in
      lock.lock()
      defer {
        finished = true
        lock.unlock()
        semaphore.signal()
      }
      guard let items = response?.mapItems, !items.isEmpty else { return }

      if let targetCoord = coordinate {
        let targetLoc = CLLocation(latitude: targetCoord.latitude, longitude: targetCoord.longitude)
        let nearby = items.compactMap { item -> (item: MKMapItem, dist: CLLocationDistance, hasPostal: Bool)? in
          guard let itemLoc = item.placemark.location else { return nil }
          let dist = itemLoc.distance(from: targetLoc)
          guard dist <= 3500 else { return nil }
          return (item, dist, item.placemark.postalAddress != nil)
        }
        foundItem = nearby.sorted { a, b in
          if a.hasPostal != b.hasPostal { return a.hasPostal }
          return a.dist < b.dist
        }.first?.item
      } else {
        foundItem = items.first { $0.placemark.postalAddress != nil } ?? items.first
      }
    }

    let waitResult = semaphore.wait(timeout: .now() + 2.5)
    lock.lock()
    let alreadyDone = finished
    let resolved = foundItem
    lock.unlock()

    if waitResult == .timedOut && !alreadyDone {
      search.cancel()
    }
    return resolved
  }

  private func geocoderMapItemSync(query: String, coordinate: CLLocationCoordinate2D?) -> MKMapItem? {
    guard coordinate != nil || !query.isEmpty else { return nil }

    let semaphore = DispatchSemaphore(value: 0)
    let lock = NSLock()
    var finished = false
    var resolvedItem: MKMapItem?
    let geocoder = CLGeocoder()

    let handlePlacemarks: ([CLPlacemark]?, Error?) -> Void = { placemarks, _ in
      lock.lock()
      defer {
        finished = true
        lock.unlock()
        semaphore.signal()
      }
      guard let placemark = placemarks?.first else { return }
      let targetCoord = coordinate ?? placemark.location?.coordinate
      guard let finalCoord = targetCoord else { return }

      let postal = placemark.postalAddress ?? self.buildPostalAddress(from: placemark, fallbackQuery: query)
      let mkPlacemark = MKPlacemark(coordinate: finalCoord, postalAddress: postal)
      let mapItem = MKMapItem(placemark: mkPlacemark)
      if !query.isEmpty {
        let firstPart = query.split(separator: ",").first.map { String($0).trimmingCharacters(in: .whitespacesAndNewlines) } ?? query
        mapItem.name = firstPart.isEmpty ? placemark.name : firstPart
      } else {
        mapItem.name = placemark.name
      }
      resolvedItem = mapItem
    }

    if let coord = coordinate {
      geocoder.reverseGeocodeLocation(
        CLLocation(latitude: coord.latitude, longitude: coord.longitude),
        completionHandler: handlePlacemarks
      )
    } else {
      geocoder.geocodeAddressString(query, completionHandler: handlePlacemarks)
    }

    let waitResult = semaphore.wait(timeout: .now() + 2.5)
    lock.lock()
    let alreadyDone = finished
    let item = resolvedItem
    lock.unlock()

    if waitResult == .timedOut && !alreadyDone {
      geocoder.cancelGeocode()
    }
    return item
  }

  private func buildPostalAddress(from placemark: CLPlacemark, fallbackQuery: String) -> CNPostalAddress {
    let mutable = CNMutablePostalAddress()
    let streetParts = [placemark.thoroughfare, placemark.subThoroughfare]
      .compactMap { $0?.trimmingCharacters(in: .whitespacesAndNewlines) }
      .filter { !$0.isEmpty }
    let parsedFallback = self.parseItalianPostalAddress(from: fallbackQuery)

    mutable.street = streetParts.isEmpty ? parsedFallback.street : streetParts.joined(separator: " ")
    mutable.postalCode = placemark.postalCode ?? parsedFallback.postalCode
    mutable.city = placemark.locality ?? placemark.subAdministrativeArea ?? parsedFallback.city
    mutable.state = placemark.administrativeArea ?? ""
    mutable.country = placemark.country ?? "Italia"
    mutable.isoCountryCode = placemark.isoCountryCode ?? "IT"
    return mutable
  }

  private func fallbackPostalMapItem(title: String, coordinate: CLLocationCoordinate2D) -> MKMapItem {
    let postal = self.parseItalianPostalAddress(from: title)
    let placemark = MKPlacemark(coordinate: coordinate, postalAddress: postal)
    let mapItem = MKMapItem(placemark: placemark)
    let trimmed = title.trimmingCharacters(in: .whitespacesAndNewlines)
    if !trimmed.isEmpty {
      let firstPart = trimmed.split(separator: ",").first.map { String($0).trimmingCharacters(in: .whitespacesAndNewlines) } ?? trimmed
      mapItem.name = firstPart.isEmpty ? trimmed : firstPart
    }
    return mapItem
  }

  private func parseItalianPostalAddress(from raw: String) -> CNPostalAddress {
    let mutable = CNMutablePostalAddress()
    mutable.country = "Italia"
    mutable.isoCountryCode = "IT"

    let clean = raw.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !clean.isEmpty else { return mutable }

    let parts = clean
      .split(separator: ",")
      .map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }
      .filter { !$0.isEmpty }

    var capValue = ""
    var cityValue = ""
    var capPartIndex: Int?

    if let regex = try? NSRegularExpression(pattern: "\\b(\\d{5})\\b", options: []) {
      for (idx, part) in parts.enumerated() {
        let nsRange = NSRange(part.startIndex..<part.endIndex, in: part)
        if let match = regex.firstMatch(in: part, options: [], range: nsRange),
           let capRange = Range(match.range(at: 1), in: part) {
          capValue = String(part[capRange])
          capPartIndex = idx
          let afterCap = String(part[capRange.upperBound...])
            .trimmingCharacters(in: .whitespacesAndNewlines)
          if !afterCap.isEmpty {
            cityValue = afterCap
          }
          break
        }
      }
    }

    if let capIdx = capPartIndex {
      mutable.postalCode = capValue
      if !cityValue.isEmpty {
        mutable.city = cityValue
      } else if capIdx + 1 < parts.count {
        mutable.city = parts[capIdx + 1]
      }
      if capIdx > 0 {
        mutable.street = parts[capIdx - 1]
      }
    } else if parts.count >= 2 {
      mutable.street = parts[0]
      let lastPart = parts[parts.count - 1]
      if lastPart.lowercased() != "italia" {
        mutable.city = lastPart
      } else if parts.count >= 3 {
        mutable.city = parts[parts.count - 2]
      }
    } else {
      mutable.street = clean
    }

    return mutable
  }

  private func formatDisplayLocation(
    mapItem: MKMapItem,
    fallbackTitle: String,
    existingLocation: String?
  ) -> String {
    if let postal = mapItem.placemark.postalAddress {
      let formatted = CNPostalAddressFormatter
        .string(from: postal, style: .mailingAddress)
        .trimmingCharacters(in: .whitespacesAndNewlines)
      let itemName = mapItem.name?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
      if !itemName.isEmpty,
         !formatted.isEmpty,
         !formatted.localizedCaseInsensitiveContains(itemName) {
        return "\(itemName)\n\(formatted)"
      }
      if !formatted.isEmpty {
        return formatted
      }
    }
    if let itemName = mapItem.name?.trimmingCharacters(in: .whitespacesAndNewlines), !itemName.isEmpty {
      return itemName
    }
    if !fallbackTitle.isEmpty {
      return fallbackTitle
    }
    return existingLocation ?? ""
  }

  private func sourceTypeString(_ sourceType: EKSourceType?) -> String {
    guard let sourceType = sourceType else { return "local" }
    switch sourceType {
    case .local: return "local"
    case .exchange: return "exchange"
    case .calDAV: return "caldav"
    case .mobileMe: return "mobileme"
    case .subscribed: return "subscribed"
    case .birthdays: return "birthdays"
    @unknown default: return "local"
    }
  }

  private func hexStringFromCGColor(_ cgColor: CGColor?) -> String? {
    guard let color = cgColor else { return nil }
    let srgbColor: CGColor
    if let srgbSpace = CGColorSpace(name: CGColorSpace.sRGB),
       let converted = color.converted(to: srgbSpace, intent: .defaultIntent, options: nil) {
      srgbColor = converted
    } else {
      srgbColor = color
    }
    guard let components = srgbColor.components else { return nil }
    let r: CGFloat
    let g: CGFloat
    let b: CGFloat
    if components.count >= 3 {
      r = components[0]
      g = components[1]
      b = components[2]
    } else if components.count >= 1 {
      r = components[0]
      g = components[0]
      b = components[0]
    } else {
      return nil
    }
    let clampByte = { (v: CGFloat) -> Int in
      let clamped = min(max(Double(v), 0.0), 1.0)
      return Int((clamped * 255.0).rounded())
    }
    return String(format: "#%02x%02x%02x", clampByte(r), clampByte(g), clampByte(b))
  }

  private func cgColorFromHex(_ hex: String) -> CGColor? {
    var clean = hex.trimmingCharacters(in: .whitespacesAndNewlines)
    if clean.hasPrefix("#") {
      clean.removeFirst()
    }
    guard clean.count == 6 || clean.count == 8,
          let val = UInt64(clean, radix: 16) else {
      return nil
    }
    let r: CGFloat
    let g: CGFloat
    let b: CGFloat
    let a: CGFloat
    if clean.count == 6 {
      r = CGFloat((val & 0xFF0000) >> 16) / 255.0
      g = CGFloat((val & 0x00FF00) >> 8) / 255.0
      b = CGFloat(val & 0x0000FF) / 255.0
      a = 1.0
    } else {
      r = CGFloat((val & 0xFF000000) >> 24) / 255.0
      g = CGFloat((val & 0x00FF0000) >> 16) / 255.0
      b = CGFloat((val & 0x0000FF00) >> 8) / 255.0
      a = CGFloat(val & 0x000000FF) / 255.0
    }
    return CGColor(srgbRed: r, green: g, blue: b, alpha: a)
  }

  // MARK: - Helpers MapKit Multi-Route & Waypoint Locking

  private func calculateAutomobileRoutes(
    source: CLLocationCoordinate2D,
    dest: CLLocationCoordinate2D,
    departureDate: Date?,
    alternates: Bool
  ) async -> [MKRoute] {
    let request = MKDirections.Request()
    request.source = MKMapItem(placemark: MKPlacemark(coordinate: source))
    request.destination = MKMapItem(placemark: MKPlacemark(coordinate: dest))
    request.transportType = .automobile
    request.requestsAlternateRoutes = alternates
    request.departureDate = departureDate

    let directions = MKDirections(request: request)
    do {
      let response = try await directions.calculate()
      return response.routes
    } catch {
      print("StudICIAlarms: calculateAutomobileRoutes error: \(error.localizedDescription)")
      return []
    }
  }

  private func calculateSingleETA(
    source: CLLocationCoordinate2D,
    dest: CLLocationCoordinate2D,
    departureDate: Date?
  ) async -> (travelTime: Double, distance: Double)? {
    let request = MKDirections.Request()
    request.source = MKMapItem(placemark: MKPlacemark(coordinate: source))
    request.destination = MKMapItem(placemark: MKPlacemark(coordinate: dest))
    request.transportType = .automobile
    request.requestsAlternateRoutes = false
    request.departureDate = departureDate

    let directions = MKDirections(request: request)
    do {
      let eta = try await directions.calculateETA()
      if eta.expectedTravelTime > 0 && eta.distance > 0 {
        return (eta.expectedTravelTime, eta.distance)
      }
      return nil
    } catch {
      print("StudICIAlarms: calculateSingleETA error: \(error.localizedDescription)")
      return nil
    }
  }

  private func findMatchingFreshRoute(
    for saved: SavedCarRouteEvalInput,
    in candidates: [MKRoute],
    usedIndices: Set<Int>
  ) -> (index: Int, route: MKRoute)? {
    guard !candidates.isEmpty else { return nil }
    let savedNameNorm = (saved.name ?? "")
      .trimmingCharacters(in: .whitespacesAndNewlines)
      .lowercased()
    let maxDistDiff = max(500.0, saved.distanceMeters * 0.08)

    var bestIdx: Int? = nil
    var bestRoute: MKRoute? = nil
    var bestScore = Double.greatestFiniteMagnitude

    for (idx, cand) in candidates.enumerated() {
      guard !usedIndices.contains(idx), cand.distance > 0, cand.expectedTravelTime > 0 else {
        continue
      }
      let distDiff = abs(cand.distance - saved.distanceMeters)
      guard distDiff <= maxDistDiff else { continue }

      var maxWpDist: Double = 0.0
      if !saved.waypoints.isEmpty {
        var wpMismatch = false
        for wp in saved.waypoints {
          let coord = CLLocationCoordinate2D(latitude: wp.latitude, longitude: wp.longitude)
          let d = self.minDistanceMetersToPolyline(coord: coord, polyline: cand.polyline)
          if d > 250.0 {
            wpMismatch = true
            break
          }
          if d > maxWpDist { maxWpDist = d }
        }
        if wpMismatch { continue }
      }

      let candNameNorm = self.cleanPrimaryRouteName(cand).lowercased()
      let nameMatches = !savedNameNorm.isEmpty && (
        candNameNorm == savedNameNorm
          || savedNameNorm.contains(candNameNorm)
          || candNameNorm.contains(savedNameNorm)
      )
      let nameBonus: Double = nameMatches ? -400.0 : 0.0
      let score = maxWpDist * 2.0 + distDiff + nameBonus

      if score < bestScore {
        bestScore = score
        bestIdx = idx
        bestRoute = cand
      }
    }

    if let idx = bestIdx, let route = bestRoute {
      return (idx, route)
    }
    return nil
  }

  private func calculateWaypointLockedETA(
    chain: [CLLocationCoordinate2D],
    departureDate: Date?
  ) async -> (totalTime: Double, totalDistance: Double)? {
    guard chain.count >= 2 else { return nil }
    let legCount = chain.count - 1

    // Se è impostato un departureDate futuro, esegue gli spezzoni in sequenza avanzando
    // l'orario di partenza di ciascuna tratta della durata cumulata delle tratte precedenti.
    if let startDep = departureDate {
      var sumTime: Double = 0
      var sumDist: Double = 0
      for idx in 0..<legCount {
        let legDep = startDep.addingTimeInterval(sumTime)
        guard let eta = await self.calculateSingleETA(
          source: chain[idx],
          dest: chain[idx + 1],
          departureDate: legDep
        ) else {
          return nil
        }
        sumTime += eta.travelTime
        sumDist += eta.distance
      }
      return (sumTime, sumDist)
    }

    return await withTaskGroup(of: (Int, (travelTime: Double, distance: Double)?).self) { group in
      for idx in 0..<legCount {
        let fromCoord = chain[idx]
        let toCoord = chain[idx + 1]
        group.addTask {
          let eta = await self.calculateSingleETA(
            source: fromCoord,
            dest: toCoord,
            departureDate: nil
          )
          return (idx, eta)
        }
      }

      var legResults = Array<(travelTime: Double, distance: Double)?>(repeating: nil, count: legCount)
      for await (idx, res) in group {
        legResults[idx] = res
      }

      var sumTime: Double = 0
      var sumDist: Double = 0
      for maybeLeg in legResults {
        guard let leg = maybeLeg else { return nil }
        sumTime += leg.travelTime
        sumDist += leg.distance
      }
      return (sumTime, sumDist)
    }
  }

  private func calculateWaypointLockedRoute(
    chain: [CLLocationCoordinate2D],
    departureDate: Date?
  ) async -> (totalTime: Double, totalDistance: Double)? {
    guard chain.count >= 2 else { return nil }
    let legCount = chain.count - 1

    if let startDep = departureDate {
      var sumTime: Double = 0
      var sumDist: Double = 0
      for idx in 0..<legCount {
        let legDep = startDep.addingTimeInterval(sumTime)
        let routes = await self.calculateAutomobileRoutes(
          source: chain[idx],
          dest: chain[idx + 1],
          departureDate: legDep,
          alternates: false
        )
        guard let r = routes.first, r.distance > 0, r.expectedTravelTime > 0 else {
          return nil
        }
        sumTime += r.expectedTravelTime
        sumDist += r.distance
      }
      return (sumTime, sumDist)
    }

    return await withTaskGroup(of: (Int, MKRoute?).self) { group in
      for idx in 0..<legCount {
        let fromCoord = chain[idx]
        let toCoord = chain[idx + 1]
        group.addTask {
          let routes = await self.calculateAutomobileRoutes(
            source: fromCoord,
            dest: toCoord,
            departureDate: nil,
            alternates: false
          )
          return (idx, routes.first)
        }
      }

      var legRoutes = Array<MKRoute?>(repeating: nil, count: legCount)
      for await (idx, route) in group {
        legRoutes[idx] = route
      }

      var sumTime: Double = 0
      var sumDist: Double = 0
      for maybeRoute in legRoutes {
        guard let r = maybeRoute, r.distance > 0, r.expectedTravelTime > 0 else {
          return nil
        }
        sumTime += r.expectedTravelTime
        sumDist += r.distance
      }
      return (sumTime, sumDist)
    }
  }

  private func cleanPrimaryRouteName(_ route: MKRoute) -> String {
    let trimmed = route.name.trimmingCharacters(in: .whitespacesAndNewlines)
    if !trimmed.isEmpty {
      return trimmed
    }
    let fallback = self.extractSecondaryRoadNames(from: route, excluding: "")
    if let first = fallback.first {
      return first
    }
    return "Percorso principale"
  }

  private func extractSecondaryRoadNames(from route: MKRoute, excluding primary: String) -> [String] {
    let exclNorm = primary
      .lowercased()
      .replacingOccurrences(of: "via ", with: "")
      .trimmingCharacters(in: .whitespacesAndNewlines)

    let sortedSteps = route.steps.sorted { $0.distance > $1.distance }
    var collected: [String] = []
    let pattern = "(?:su|per|verso|lungo|onto|on|along)\\s+([A-Za-zÀ-ÿ0-9][A-Za-zÀ-ÿ0-9'\\s\\-/.]{2,34})"
    let regex = try? NSRegularExpression(pattern: pattern, options: [])

    for step in sortedSteps where step.distance >= 300 {
      let instr = step.instructions.trimmingCharacters(in: .whitespacesAndNewlines)
      guard !instr.isEmpty, let rx = regex else { continue }
      let nsRange = NSRange(instr.startIndex..<instr.endIndex, in: instr)
      if let match = rx.firstMatch(in: instr, options: [], range: nsRange),
         let r = Range(match.range(at: 1), in: instr) {
        let candidate = String(instr[r])
          .trimmingCharacters(in: .whitespacesAndNewlines)
        let candNorm = candidate
          .lowercased()
          .replacingOccurrences(of: "via ", with: "")
          .trimmingCharacters(in: .whitespacesAndNewlines)
        if candNorm.count >= 2,
           candNorm != exclNorm,
           !exclNorm.contains(candNorm),
           !candNorm.contains("rotatoria"),
           !candNorm.contains("uscita"),
           !candNorm.contains("svincolo"),
           !candNorm.contains("rampa"),
           !collected.contains(where: { $0.lowercased() == candidate.lowercased() }) {
          collected.append(candidate)
          if collected.count >= 2 { break }
        }
      }
    }
    return collected
  }

  private func extractStrategicWaypoints(
    from route: MKRoute,
    otherRoutes: [MKRoute] = []
  ) -> [CLLocationCoordinate2D] {
    let totalDist = route.distance
    guard totalDist >= 800.0, route.polyline.pointCount >= 3 else {
      return []
    }

    if totalDist < 3500.0 {
      if let mid = self.samplePolylineAtFraction(route.polyline, fraction: 0.5) {
        return [mid]
      }
      return []
    }

    // Raccoglie candidati puliti (step rettilinei lontani da rotatorie/svincoli + campioni lungo la polilinea)
    // e privilegia i tratti in cui questa strada DIVERGE maggiormente dalle alternative (anche nel tratto iniziale o finale).
    struct WaypointCandidate {
      let coord: CLLocationCoordinate2D
      let frac: Double
      let stepLen: Double
      let minDistToOthers: Double
    }

    let distToOtherRoutes: (CLLocationCoordinate2D) -> Double = { coord in
      guard !otherRoutes.isEmpty else { return 0.0 }
      var minDist = Double.greatestFiniteMagnitude
      for other in otherRoutes {
        let d = self.minDistanceMetersToPolyline(coord: coord, polyline: other.polyline)
        if d < minDist { minDist = d }
      }
      return minDist.isFinite ? minDist : 0.0
    }

    var candidates: [WaypointCandidate] = []
    var cumulative: Double = 0
    for step in route.steps {
      let stepMidDist = cumulative + step.distance * 0.5
      let frac = stepMidDist / totalDist
      let lowInstr = step.instructions.lowercased()
      let isRampOrRoundabout = lowInstr.contains("rotatoria")
        || lowInstr.contains("rampa")
        || lowInstr.contains("uscita")
        || lowInstr.contains("svincolo")

      if !isRampOrRoundabout && step.distance >= 300.0 && step.polyline.pointCount >= 2 && frac >= 0.08 && frac <= 0.92 {
        if let c = self.samplePolylineAtFraction(step.polyline, fraction: 0.5) {
          candidates.append(
            WaypointCandidate(
              coord: c,
              frac: frac,
              stepLen: step.distance,
              minDistToOthers: distToOtherRoutes(c)
            )
          )
        }
      }
      cumulative += step.distance
    }

    // Se ci sono percorsi alternativi, campiona anche regolarmente dal 10% al 90%
    // così anche una divergenza nel tratto iniziale (es. 10%-30%) o finale viene sempre catturata.
    if !otherRoutes.isEmpty {
      for pct in stride(from: 10, through: 90, by: 6) {
        let frac = Double(pct) / 100.0
        if let c = self.samplePolylineAtFraction(route.polyline, fraction: frac) {
          candidates.append(
            WaypointCandidate(
              coord: c,
              frac: frac,
              stepLen: 350.0,
              minDistToOthers: distToOtherRoutes(c)
            )
          )
        }
      }
    }

    var chosen: [WaypointCandidate] = []

    if !otherRoutes.isEmpty && !candidates.isEmpty {
      // 1° waypoint: punto di MASSIMA divergenza rispetto a tutte le strade alternative
      if let bestDiv = candidates.max(by: { a, b in
        let scoreA = a.minDistToOthers * 2.5 + min(a.stepLen, 1500.0) * 0.08
        let scoreB = b.minDistToOthers * 2.5 + min(b.stepLen, 1500.0) * 0.08
        return scoreA < scoreB
      }) {
        chosen.append(bestDiv)
        // 2° waypoint: nell'altra metà della tratta (lontano almeno 500m dal 1°), ancora favorendo la divergenza
        let bestSecond = candidates
          .filter { cand in
            let distFromFirst = MKMapPoint(cand.coord).distance(to: MKMapPoint(bestDiv.coord))
            return distFromFirst >= max(500.0, totalDist * 0.18)
          }
          .max(by: { a, b in
            let sepA = abs(a.frac - bestDiv.frac)
            let sepB = abs(b.frac - bestDiv.frac)
            let scoreA = a.minDistToOthers * 1.8 + sepA * 400.0 + min(a.stepLen, 1500.0) * 0.08
            let scoreB = b.minDistToOthers * 1.8 + sepB * 400.0 + min(b.stepLen, 1500.0) * 0.08
            return scoreA < scoreB
          })
        if let second = bestSecond {
          chosen.append(second)
        }
      }
    } else {
      // Nessuna alternativa: seleziona lo step più lungo nella prima e nella seconda metà
      let firstHalf = candidates
        .filter { $0.frac >= 0.18 && $0.frac <= 0.48 }
        .max(by: { $0.stepLen < $1.stepLen })
      let secondHalf = candidates
        .filter { $0.frac > 0.52 && $0.frac <= 0.84 }
        .max(by: { $0.stepLen < $1.stepLen })
      if let p1 = firstHalf { chosen.append(p1) }
      if let p2 = secondHalf { chosen.append(p2) }
    }

    if chosen.isEmpty {
      if let wp1 = self.samplePolylineAtFraction(route.polyline, fraction: 0.34) {
        chosen.append(WaypointCandidate(coord: wp1, frac: 0.34, stepLen: 0, minDistToOthers: 0))
      }
      if let wp2 = self.samplePolylineAtFraction(route.polyline, fraction: 0.68) {
        chosen.append(WaypointCandidate(coord: wp2, frac: 0.68, stepLen: 0, minDistToOthers: 0))
      }
    }

    chosen.sort { $0.frac < $1.frac }

    var out: [CLLocationCoordinate2D] = []
    for item in chosen {
      if let last = out.last {
        if MKMapPoint(last).distance(to: MKMapPoint(item.coord)) < 500.0 {
          continue
        }
      }
      out.append(item.coord)
    }
    return out
  }

  private func samplePolylineCoordinates(
    _ polyline: MKPolyline,
    maxPoints: Int = 260
  ) -> [CLLocationCoordinate2D] {
    let count = polyline.pointCount
    guard count > 0 else { return [] }
    let pts = polyline.points()
    if count <= maxPoints {
      var out: [CLLocationCoordinate2D] = []
      out.reserveCapacity(count)
      for i in 0..<count {
        out.append(pts[i].coordinate)
      }
      return out
    }
    var out: [CLLocationCoordinate2D] = []
    out.reserveCapacity(maxPoints)
    let step = Double(count - 1) / Double(maxPoints - 1)
    for idx in 0..<maxPoints {
      let srcIdx = min(count - 1, Int(round(Double(idx) * step)))
      out.append(pts[srcIdx].coordinate)
    }
    return out
  }

  private func samplePolylineAtFraction(_ polyline: MKPolyline, fraction: Double) -> CLLocationCoordinate2D? {
    let count = polyline.pointCount
    guard count >= 2 else {
      return count == 1 ? polyline.points()[0].coordinate : nil
    }
    let pts = polyline.points()
    var segLengths: [Double] = []
    segLengths.reserveCapacity(count - 1)
    var total: Double = 0
    for i in 0..<(count - 1) {
      let d = pts[i].distance(to: pts[i + 1])
      segLengths.append(d)
      total += d
    }
    guard total > 0 else { return pts[count / 2].coordinate }

    let target = max(0.0, min(1.0, fraction)) * total
    var acc: Double = 0
    for i in 0..<(count - 1) {
      let seg = segLengths[i]
      if acc + seg >= target && seg > 0 {
        let t = (target - acc) / seg
        let x = pts[i].x + (pts[i + 1].x - pts[i].x) * t
        let y = pts[i].y + (pts[i + 1].y - pts[i].y) * t
        return MKMapPoint(x: x, y: y).coordinate
      }
      acc += seg
    }
    return pts[count - 1].coordinate
  }

  private func minDistanceMetersToPolyline(coord: CLLocationCoordinate2D, polyline: MKPolyline) -> Double {
    let count = polyline.pointCount
    guard count >= 1 else { return Double.greatestFiniteMagnitude }
    let target = MKMapPoint(coord)
    let pts = polyline.points()
    if count == 1 {
      return target.distance(to: pts[0])
    }

    var minDist = Double.greatestFiniteMagnitude
    for i in 0..<(count - 1) {
      let a = pts[i]
      let b = pts[i + 1]
      let dx = b.x - a.x
      let dy = b.y - a.y
      let lenSq = dx * dx + dy * dy
      let closest: MKMapPoint
      if lenSq <= 0.000001 {
        closest = a
      } else {
        let t = max(0.0, min(1.0, ((target.x - a.x) * dx + (target.y - a.y) * dy) / lenSq))
        closest = MKMapPoint(x: a.x + t * dx, y: a.y + t * dy)
      }
      let d = target.distance(to: closest)
      if d < minDist {
        minDist = d
      }
    }
    return minDist
  }

  private func findMatchingReverseRoute(outbound: MKRoute, returnCandidates: [MKRoute]) -> MKRoute? {
    guard !returnCandidates.isEmpty else { return nil }
    let outName = outbound.name.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
    let outMid = self.samplePolylineAtFraction(outbound.polyline, fraction: 0.5)

    var best: MKRoute? = nil
    var bestScore = Double.greatestFiniteMagnitude

    for cand in returnCandidates where cand.distance > 0 && cand.expectedTravelTime > 0 {
      let distDiff = abs(cand.distance - outbound.distance)
      guard distDiff <= max(1500.0, outbound.distance * 0.18) else { continue }
      let candName = cand.name.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
      let nameBonus: Double = (!outName.isEmpty && outName == candName) ? -600.0 : 0.0
      var midPenalty: Double = 0.0
      if let m = outMid {
        midPenalty = self.minDistanceMetersToPolyline(coord: m, polyline: cand.polyline)
      }
      let score = distDiff + midPenalty * 1.5 + nameBonus
      if score < bestScore {
        bestScore = score
        best = cand
      }
    }
    return best
  }

  #if canImport(UIKit)
  private static func findTopMostViewController() -> UIViewController? {
    let scenes = UIApplication.shared.connectedScenes
      .compactMap { $0 as? UIWindowScene }
      .filter { $0.activationState == .foregroundActive || $0.activationState == .foregroundInactive }
    let keyWindow = scenes
      .flatMap { $0.windows }
      .first { $0.isKeyWindow } ?? scenes.flatMap { $0.windows }.first
    guard var top = keyWindow?.rootViewController else { return nil }
    while let presented = top.presentedViewController {
      top = presented
    }
    return top
  }

  private static func uiColorFromHex(_ hex: String) -> UIColor {
    var hexSanitized = hex.trimmingCharacters(in: .whitespacesAndNewlines)
    hexSanitized = hexSanitized.replacingOccurrences(of: "#", with: "")
    var rgb: UInt64 = 0
    guard Scanner(string: hexSanitized).scanHexInt64(&rgb) else {
      return UIColor.systemBlue
    }
    let red = CGFloat((rgb & 0xFF0000) >> 16) / 255.0
    let green = CGFloat((rgb & 0x00FF00) >> 8) / 255.0
    let blue = CGFloat(rgb & 0x0000FF) / 255.0
    return UIColor(red: red, green: green, blue: blue, alpha: 1.0)
  }
  #endif

  #if canImport(AlarmKit)
  @available(iOS 26.0, *)
  private func weekdayFromInt(_ day: Int) -> [Locale.Weekday] {
    switch day {
    case 1: return [.sunday]
    case 2: return [.monday]
    case 3: return [.tuesday]
    case 4: return [.wednesday]
    case 5: return [.thursday]
    case 6: return [.friday]
    case 7: return [.saturday]
    default: return []
    }
  }

  @available(iOS 26.0, *)
  private func colorFromHex(_ hex: String) -> Color {
    var hexSanitized = hex.trimmingCharacters(in: .whitespacesAndNewlines)
    hexSanitized = hexSanitized.replacingOccurrences(of: "#", with: "")
    var rgb: UInt64 = 0
    Scanner(string: hexSanitized).scanHexInt64(&rgb)
    let red = Double((rgb & 0xFF0000) >> 16) / 255.0
    let green = Double((rgb & 0x00FF00) >> 8) / 255.0
    let blue = Double(rgb & 0x0000FF) / 255.0
    return Color(red: red, green: green, blue: blue)
  }
  #endif
}

#if canImport(UIKit)
@available(iOS 16.0, *)
private final class RestrictedCalendarSheetController:
  UIViewController,
  UICalendarSelectionSingleDateDelegate,
  UIGestureRecognizerDelegate
{
  private let initialDate: Date
  private let allowedWeekdays: Set<Int>
  private let accentColor: UIColor
  private var onComplete: ((String?) -> Void)?
  private var didComplete = false
  private let dimView = UIView()
  private let cardContainer = UIView()
  private let gregorianCalendar: Calendar = {
    var cal = Calendar(identifier: .gregorian)
    cal.locale = Locale(identifier: "it_IT")
    cal.firstWeekday = 2 // Lunedì
    return cal
  }()

  init(
    initialDate: Date,
    allowedWeekdays: Set<Int>,
    accentColor: UIColor,
    onComplete: @escaping (String?) -> Void
  ) {
    self.initialDate = initialDate
    self.allowedWeekdays = allowedWeekdays
    self.accentColor = accentColor
    self.onComplete = onComplete
    super.init(nibName: nil, bundle: nil)
  }

  required init?(coder: NSCoder) {
    fatalError("init(coder:) has not been implemented")
  }

  private func finish(_ value: String?) {
    guard !didComplete else { return }
    didComplete = true
    let cb = onComplete
    onComplete = nil
    cb?(value)
  }

  override func viewDidLoad() {
    super.viewDidLoad()
    overrideUserInterfaceStyle = .dark
    view.backgroundColor = .clear

    // Sfondo leggero che chiude il popover al tap fuori (identico al UIDatePicker nativo)
    dimView.translatesAutoresizingMaskIntoConstraints = false
    dimView.backgroundColor = UIColor.black.withAlphaComponent(0.28)
    dimView.alpha = 0
    view.addSubview(dimView)

    let tapOutside = UITapGestureRecognizer(target: self, action: #selector(handleOutsideTap))
    tapOutside.delegate = self
    dimView.addGestureRecognizer(tapOutside)

    // Contenitore floating con ombra morbida e forma arrotondata continua stile popover iOS
    cardContainer.translatesAutoresizingMaskIntoConstraints = false
    cardContainer.backgroundColor = .clear
    cardContainer.layer.shadowColor = UIColor.black.cgColor
    cardContainer.layer.shadowOpacity = 0.45
    cardContainer.layer.shadowRadius = 24
    cardContainer.layer.shadowOffset = CGSize(width: 0, height: 10)
    cardContainer.alpha = 0
    cardContainer.transform = CGAffineTransform(scaleX: 0.92, y: 0.92)
    view.addSubview(cardContainer)

    let blurEffect = UIBlurEffect(style: .systemChromeMaterialDark)
    let blurView = UIVisualEffectView(effect: blurEffect)
    blurView.translatesAutoresizingMaskIntoConstraints = false
    blurView.layer.cornerRadius = 26
    blurView.layer.cornerCurve = .continuous
    blurView.layer.masksToBounds = true
    blurView.layer.borderWidth = 0.8
    blurView.layer.borderColor = UIColor.white.withAlphaComponent(0.14).cgColor
    cardContainer.addSubview(blurView)

    let tintOverlay = UIView()
    tintOverlay.translatesAutoresizingMaskIntoConstraints = false
    tintOverlay.backgroundColor = UIColor(red: 0.16, green: 0.16, blue: 0.18, alpha: 0.42)
    tintOverlay.isUserInteractionEnabled = false
    blurView.contentView.addSubview(tintOverlay)

    let calendarView = UICalendarView()
    calendarView.translatesAutoresizingMaskIntoConstraints = false
    calendarView.calendar = gregorianCalendar
    calendarView.locale = Locale(identifier: "it_IT")
    calendarView.fontDesign = .rounded
    calendarView.tintColor = accentColor
    calendarView.backgroundColor = .clear

    let initialComps = gregorianCalendar.dateComponents([.year, .month, .day], from: initialDate)
    calendarView.visibleDateComponents = initialComps

    let selection = UICalendarSelectionSingleDate(delegate: self)
    if canSelectDateComponents(initialComps) {
      selection.selectedDate = initialComps
    }
    calendarView.selectionBehavior = selection
    blurView.contentView.addSubview(calendarView)

    let maxCardWidth = min(334.0, UIScreen.main.bounds.width - 36.0)

    NSLayoutConstraint.activate([
      dimView.topAnchor.constraint(equalTo: view.topAnchor),
      dimView.leadingAnchor.constraint(equalTo: view.leadingAnchor),
      dimView.trailingAnchor.constraint(equalTo: view.trailingAnchor),
      dimView.bottomAnchor.constraint(equalTo: view.bottomAnchor),

      cardContainer.centerXAnchor.constraint(equalTo: view.centerXAnchor),
      cardContainer.centerYAnchor.constraint(equalTo: view.centerYAnchor, constant: -16),
      cardContainer.widthAnchor.constraint(equalToConstant: maxCardWidth),

      blurView.topAnchor.constraint(equalTo: cardContainer.topAnchor),
      blurView.leadingAnchor.constraint(equalTo: cardContainer.leadingAnchor),
      blurView.trailingAnchor.constraint(equalTo: cardContainer.trailingAnchor),
      blurView.bottomAnchor.constraint(equalTo: cardContainer.bottomAnchor),

      tintOverlay.topAnchor.constraint(equalTo: blurView.contentView.topAnchor),
      tintOverlay.leadingAnchor.constraint(equalTo: blurView.contentView.leadingAnchor),
      tintOverlay.trailingAnchor.constraint(equalTo: blurView.contentView.trailingAnchor),
      tintOverlay.bottomAnchor.constraint(equalTo: blurView.contentView.bottomAnchor),

      calendarView.topAnchor.constraint(equalTo: blurView.contentView.topAnchor, constant: 8),
      calendarView.leadingAnchor.constraint(equalTo: blurView.contentView.leadingAnchor, constant: 10),
      calendarView.trailingAnchor.constraint(equalTo: blurView.contentView.trailingAnchor, constant: -10),
      calendarView.bottomAnchor.constraint(equalTo: blurView.contentView.bottomAnchor, constant: -8),
    ])
  }

  override func viewDidAppear(_ animated: Bool) {
    super.viewDidAppear(animated)
    UIView.animate(
      withDuration: 0.24,
      delay: 0,
      usingSpringWithDamping: 0.86,
      initialSpringVelocity: 0.4,
      options: [.curveEaseOut]
    ) {
      self.dimView.alpha = 1
      self.cardContainer.alpha = 1
      self.cardContainer.transform = .identity
    }
  }

  private func dismissAnimated(with value: String?) {
    UIView.animate(
      withDuration: 0.16,
      delay: 0,
      options: [.curveEaseIn]
    ) {
      self.dimView.alpha = 0
      self.cardContainer.alpha = 0
      self.cardContainer.transform = CGAffineTransform(scaleX: 0.94, y: 0.94)
    } completion: { [weak self] _ in
      self?.dismiss(animated: false) {
        self?.finish(value)
      }
    }
  }

  @objc private func handleOutsideTap() {
    dismissAnimated(with: nil)
  }

  func gestureRecognizer(_ gestureRecognizer: UIGestureRecognizer, shouldReceive touch: UITouch) -> Bool {
    let pt = touch.location(in: cardContainer)
    return !cardContainer.bounds.contains(pt)
  }

  private func canSelectDateComponents(_ comps: DateComponents?) -> Bool {
    if allowedWeekdays.isEmpty { return true }
    guard let comps = comps, let date = gregorianCalendar.date(from: comps) else {
      return false
    }
    // Foundation weekday: 1 = Domenica, 2 = Lunedì, ..., 7 = Sabato -> mappa in 0 = Lun .. 6 = Dom
    let wd = gregorianCalendar.component(.weekday, from: date)
    let normalized = (wd + 5) % 7
    return allowedWeekdays.contains(normalized)
  }

  func dateSelection(
    _ selection: UICalendarSelectionSingleDate,
    canSelectDate dateComponents: DateComponents?
  ) -> Bool {
    return canSelectDateComponents(dateComponents)
  }

  func dateSelection(
    _ selection: UICalendarSelectionSingleDate,
    didSelectDate dateComponents: DateComponents?
  ) {
    guard let comps = dateComponents,
          let year = comps.year,
          let month = comps.month,
          let day = comps.day else {
      return
    }
    let iso = String(format: "%04d-%02d-%02d", year, month, day)
    dismissAnimated(with: iso)
  }
}
#endif
