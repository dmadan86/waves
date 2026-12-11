import ExpoModulesCore
import Foundation

/**
 * A flat folder of named text files in the app's iCloud Drive (ubiquity)
 * container. No server, no account of ours: the user's own iCloud stores it.
 *
 * Everything that touches the container runs off the main thread, because
 * `url(forUbiquityContainerIdentifier:)` can block on first use, and every
 * read/write goes through NSFileCoordinator so iCloud's daemon never sees a
 * half-written file. Reading a not-yet-downloaded file through the coordinator
 * downloads it first.
 *
 * Compiled with Xcode only; it cannot be exercised without a signed build on a
 * device signed in to iCloud. Exercise a backup and a restore before trusting it.
 */
public final class WavesICloudModule: Module {
  private static let containerId = "iCloud.app.wavs.mobile"
  private static let folderName = "Backup"
  private let queue = DispatchQueue(label: "app.wavs.icloud", qos: .utility)

  private struct ICloudError: Error, CustomStringConvertible {
    let code: String
    let description: String
    init(_ code: String, _ description: String) { self.code = code; self.description = description }
  }

  /// The backup folder, created if missing. Throws when iCloud is unreachable.
  private func folder() throws -> URL {
    guard FileManager.default.ubiquityIdentityToken != nil else {
      throw ICloudError("E_ICLOUD_SIGNED_OUT", "Not signed in to iCloud")
    }
    guard let root = FileManager.default.url(forUbiquityContainerIdentifier: Self.containerId) else {
      throw ICloudError("E_ICLOUD_CONTAINER", "iCloud Drive is not available for Waves")
    }
    let dir = root.appendingPathComponent(Self.folderName, isDirectory: true)
    if !FileManager.default.fileExists(atPath: dir.path) {
      try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
    }
    return dir
  }

  /// A name is ours, never a path: refuse anything that could leave the folder.
  private func url(_ name: String) throws -> URL {
    if name.isEmpty || name.contains("/") || name.hasPrefix(".") {
      throw ICloudError("E_ICLOUD_NAME", "Bad file name")
    }
    return try folder().appendingPathComponent(name, isDirectory: false)
  }

  private func info(_ url: URL, name: String) -> [String: Any?] {
    let values = try? url.resourceValues(forKeys: [.fileSizeKey, .contentModificationDateKey])
    let modified = values?.contentModificationDate.map { Int($0.timeIntervalSince1970 * 1000) }
    return ["name": name, "size": values?.fileSize ?? 0, "modifiedAt": modified]
  }

  private func coordinate<T>(
    _ build: (NSFileCoordinator, inout NSError?) -> T?
  ) throws -> T {
    let coordinator = NSFileCoordinator(filePresenter: nil)
    var error: NSError?
    let result = build(coordinator, &error)
    if let error = error { throw error }
    guard let value = result else { throw ICloudError("E_ICLOUD_IO", "iCloud file operation failed") }
    return value
  }

  private func run<T>(_ promise: Promise, _ work: @escaping () throws -> T) {
    queue.async {
      do { promise.resolve(try work()) } catch let e as ICloudError {
        promise.reject(e.code, e.description)
      } catch let e as NSError {
        // 640 is NSFileWriteOutOfSpaceError: surface it so the app can say "iCloud is full".
        let code = e.code == NSFileWriteOutOfSpaceError ? "E_ICLOUD_QUOTA" : "E_ICLOUD_IO"
        promise.reject(code, e.localizedDescription)
      }
    }
  }

  public func definition() -> ModuleDefinition {
    Name("WavesICloud")

    Function("isSignedIn") { () -> Bool in
      FileManager.default.ubiquityIdentityToken != nil
    }

    AsyncFunction("isContainerReachable") { (promise: Promise) in
      self.run(promise) { (try? self.folder()) != nil }
    }

    AsyncFunction("list") { (promise: Promise) in
      self.run(promise) {
        let dir = try self.folder()
        let urls = try FileManager.default.contentsOfDirectory(
          at: dir, includingPropertiesForKeys: nil, options: [])
        return urls.compactMap { u -> [String: Any?]? in
          var name = u.lastPathComponent
          // A file iCloud has not downloaded yet shows up as ".<name>.icloud".
          if name.hasPrefix(".") && name.hasSuffix(".icloud") {
            name = String(name.dropFirst().dropLast(".icloud".count))
          } else if name.hasPrefix(".") {
            return nil
          }
          return self.info(u, name: name)
        }
      }
    }

    AsyncFunction("read") { (name: String, promise: Promise) in
      self.run(promise) {
        let target = try self.url(name)
        // Ask iCloud to fetch it; the coordinated read below waits for the bytes.
        try? FileManager.default.startDownloadingUbiquitousItem(at: target)
        let data: Data = try self.coordinate { c, err in
          var out: Data?
          c.coordinate(readingItemAt: target, options: [], error: &err) { u in
            out = try? Data(contentsOf: u)
          }
          return out
        }
        guard let text = String(data: data, encoding: .utf8) else {
          throw ICloudError("E_ICLOUD_IO", "File is not text")
        }
        return text
      }
    }

    AsyncFunction("write") { (name: String, content: String, promise: Promise) in
      self.run(promise) {
        let target = try self.url(name)
        let _: Bool = try self.coordinate { c, err in
          var ok: Bool?
          var inner: NSError? // closure can not write err: it is inout-exclusive during the call
          c.coordinate(writingItemAt: target, options: .forReplacing, error: &err) { u in
            do { try content.data(using: .utf8)?.write(to: u, options: .atomic); ok = true } catch {
              ok = nil
              inner = error as NSError
            }
          }
          if let inner { err = inner }
          return ok
        }
        return self.info(target, name: name)
      }
    }

    AsyncFunction("rename") { (from: String, to: String, promise: Promise) in
      self.run(promise) {
        let src = try self.url(from)
        let dst = try self.url(to)
        let _: Bool = try self.coordinate { c, err in
          var ok: Bool?
          var inner: NSError? // closure can not write err: it is inout-exclusive during the call
          c.coordinate(writingItemAt: src, options: .forMoving, writingItemAt: dst,
                       options: .forReplacing, error: &err) { s, d in
            do {
              if FileManager.default.fileExists(atPath: d.path) {
                _ = try FileManager.default.replaceItemAt(d, withItemAt: s)
              } else {
                try FileManager.default.moveItem(at: s, to: d)
              }
              ok = true
            } catch { ok = nil; inner = error as NSError }
          }
          if let inner { err = inner }
          return ok
        }
        return self.info(dst, name: to)
      }
    }

    AsyncFunction("remove") { (name: String, promise: Promise) in
      self.run(promise) {
        let target = try self.url(name)
        // Also clear a placeholder, so a not-yet-downloaded file really goes.
        let placeholder = target.deletingLastPathComponent()
          .appendingPathComponent(".\(name).icloud")
        for u in [target, placeholder] where FileManager.default.fileExists(atPath: u.path) {
          let _: Bool = try self.coordinate { c, err in
            var ok: Bool?
          var inner: NSError? // closure can not write err: it is inout-exclusive during the call
            c.coordinate(writingItemAt: u, options: .forDeleting, error: &err) { d in
              do { try FileManager.default.removeItem(at: d); ok = true } catch {
                ok = nil; inner = error as NSError
              }
            }
            if let inner { err = inner }
            return ok
          }
        }
        return true
      }
    }
  }
}
