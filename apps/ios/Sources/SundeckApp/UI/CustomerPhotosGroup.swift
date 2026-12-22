#if os(iOS)
    import SundeckCore
    import SundeckSync
    import SwiftUI

    /// A customer's page › Photos (owner, 2026-12-21; website components/customer-photos.tsx): every
    /// photo from their jobs, newest first, under its date and its job. The date row opens the job
    /// when it's on this phone; a photo opens larger in a sheet.
    struct CustomerPhotosGroup: View {
        var customerId: String
        @Environment(Session.self) private var session
        @Environment(SyncService.self) private var sync
        @Environment(AppEnvironment.self) private var app
        @Environment(\.openRoute) private var openRoute
        @State private var phone: [CustomerPhoto] = []
        @State private var server: [CustomerPhoto]?
        @State private var offline = false
        @State private var showAll = false
        @State private var opened: CustomerPhoto?

        private let columns = Array(repeating: GridItem(.flexible(), spacing: 8), count: 4)

        var body: some View {
            let zone = session.company?.timeZone ?? "America/Phoenix"
            let photos = mergeCustomerPhotos(phone: phone, server: server)
            let byId = Dictionary(photos.map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a })
            let groups =
                (try? customerPhotoGroups(photos, timeZone: zone, limit: showAll ? nil : CustomerPhotosText.first))
                ?? []
            // A stack, not a Group: on an empty Group the tasks below never run, so nothing would load.
            VStack(spacing: 0) {
                // Nothing to say until the server answers.
                if !photos.isEmpty || server != nil || offline {
                    Grouped(
                        label: CustomerPhotosText.title,
                        footer: offline && server == nil ? CustomerPhotosText.offline : nil
                    ) {
                        if photos.isEmpty {
                            Text(CustomerPhotosText.empty)
                                .textRole(.body)
                                .foregroundStyle(Color.textMuted)
                                .padding(.horizontal, 16)
                                .frame(maxWidth: .infinity, minHeight: minTarget, alignment: .leading)
                        }
                        ForEach(groups) { group in
                            VStack(spacing: 0) {
                                dayRow(group)
                                LazyVGrid(columns: columns, spacing: 8) {
                                    ForEach(group.photoIds.compactMap { byId[$0] }) { photo in
                                        Button {
                                            opened = photo
                                        } label: {
                                            CustomerPhotoThumb(photo: photo)
                                        }
                                        .buttonStyle(.plain)
                                        .accessibilityLabel(
                                            ["Photo", group.date, group.job, photo.caption]
                                                .compactMap { $0 }.joined(separator: ", "))
                                    }
                                }
                                .padding(.horizontal, 16)
                                .padding(.bottom, 16)
                            }
                        }
                        if !showAll && photos.count > CustomerPhotosText.first {
                            ActionRow(CustomerPhotosText.showAll(photos.count)) { showAll = true }
                        }
                    }
                }
            }
            .task(id: "\(sync.revision)|\(session.company?.id ?? "")") {
                guard let company = session.company else { return }
                phone = phoneCustomerPhotos(sync.store, companyId: company.id, customerId: customerId)
            }
            .task(id: customerId) {
                do {
                    server = try await loadCustomerPhotos(app.api, customerId: customerId)
                    offline = false
                } catch {
                    offline = true
                }
            }
            .sheet(item: $opened) { photo in
                CustomerPhotoSheet(
                    photo: photo, timeZone: zone,
                    openJob: onPhone(photo.jobId)
                        ? {
                            opened = nil
                            openRoute(.job(photo.jobId))
                        } : nil)
            }
        }

        private func onPhone(_ jobId: String) -> Bool {
            guard let job = try? sync.store.get("job", jobId) else { return false }
            return job["deleted_at"]?.string == nil
        }

        @ViewBuilder private func dayRow(_ group: CustomerPhotoGroup) -> some View {
            let here = onPhone(group.jobId)
            let row = HStack(spacing: 12) {
                Text(group.date).font(.role(.bodyEmphasis)).foregroundStyle(Color.text)
                Spacer(minLength: 0)
                Text(group.job)
                    .textRole(.secondary)
                    .foregroundStyle(here ? Color.link : Color.textMuted)
                    .multilineTextAlignment(.trailing)
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 8)
            .frame(minHeight: minTarget)
            .contentShape(Rectangle())
            .accessibilityElement(children: .combine)
            if here {
                Button {
                    openRoute(.job(group.jobId))
                } label: {
                    row
                }
                .buttonStyle(.row)
                .accessibilityHint("Opens the job")
            } else {
                row
            }
        }
    }

    /// The photo cropped to a square: this phone's file, else the server's link.
    private struct CustomerPhotoThumb: View {
        var photo: CustomerPhoto
        @Environment(SyncService.self) private var sync
        @Environment(\.displayScale) private var displayScale
        @State private var image: UIImage?

        var body: some View {
            Color.navy
                .aspectRatio(1, contentMode: .fit)
                .overlay {
                    if let image { Image(uiImage: image).resizable().scaledToFill() }
                }
                .clipShape(RoundedRectangle(cornerRadius: CGFloat(Radius.field), style: .continuous))
                .contentShape(Rectangle())
                .task(id: photo.url) {
                    guard image == nil else { return }
                    image = await loadCustomerPhoto(photo, sync: sync, pixels: Int(displayScale * 120))
                }
        }
    }

    /// Downsized, off the main thread.
    @MainActor private func loadCustomerPhoto(_ photo: CustomerPhoto, sync: SyncService, pixels: Int) async -> UIImage?
    {
        let media = decodeJobRows(sync.store, "media", photo.jobId, as: Media.self).first { $0.id == photo.id }
        if let media, case .local(let url) = MediaLocation(media, files: sync.media) {
            return await Task.detached {
                CGImageSourceCreateWithURL(url as CFURL, nil)
                    .flatMap { PhotoCompressor.thumbnail($0, maxPixels: pixels) }.map { UIImage(cgImage: $0) }
            }.value
        }
        guard let link = photo.url.flatMap(URL.init(string:)),
            let (data, _) = try? await URLSession.shared.data(from: link)
        else { return nil }
        return await Task.detached {
            CGImageSourceCreateWithData(data as CFData, nil)
                .flatMap { PhotoCompressor.thumbnail($0, maxPixels: pixels) }.map { UIImage(cgImage: $0) }
        }.value
    }

    /// One photo, larger, with its markup, its job, its caption and Open Job.
    struct CustomerPhotoSheet: View {
        var photo: CustomerPhoto
        var timeZone: String
        /// Nil when the job isn't on this phone.
        var openJob: (() -> Void)?
        @Environment(SyncService.self) private var sync
        @Environment(\.dismiss) private var dismiss
        @State private var image: UIImage?
        @State private var failed = false

        var body: some View {
            NavigationStack {
                ScreenScroll {
                    if failed {
                        Text("Couldn’t load this photo.")
                            .textRole(.body)
                            .foregroundStyle(Color.textMuted)
                            .frame(maxWidth: .infinity, minHeight: 200)
                    } else {
                        Color.navy
                            .aspectRatio(ratio, contentMode: .fit)
                            .overlay {
                                if let image { Image(uiImage: image).resizable().scaledToFit() }
                            }
                            .overlay { MarkupLayer(shapes: parseMarkup(photo.markup).shapes) }
                            .clipShape(RoundedRectangle(cornerRadius: CGFloat(Radius.field), style: .continuous))
                            .frame(maxWidth: .infinity, maxHeight: 480)
                            .accessibilityElement()
                            .accessibilityAddTraits(.isImage)
                            .accessibilityLabel(photo.caption ?? "Photo from \(photo.job)")
                    }
                    VStack(alignment: .leading, spacing: 4) {
                        Text(photo.job).textRole(.bodyEmphasis).foregroundStyle(Color.text)
                        if let caption = photo.caption, !caption.isEmpty {
                            Text(caption).textRole(.body).foregroundStyle(Color.text)
                        }
                    }
                    if let openJob {
                        Button(CustomerPhotosText.openJob, action: openJob).buttonStyle(.secondary).fixedSize()
                    }
                }
                .navigationTitle((try? customerPhotoDate(photo.takenAt, timeZone: timeZone)) ?? "Photo")
                .navigationBarTitleDisplayMode(.inline)
                .toolbar {
                    ToolbarItem(placement: .confirmationAction) { Button("Done") { dismiss() } }
                }
            }
            .task {
                image = await loadCustomerPhoto(photo, sync: sync, pixels: 2048)
                failed = image == nil
            }
        }

        private var ratio: CGFloat {
            guard let w = photo.width, let h = photo.height, w > 0, h > 0 else { return 4 / 3 }
            return w / h
        }
    }
#endif
