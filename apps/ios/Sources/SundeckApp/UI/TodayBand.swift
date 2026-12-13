#if os(iOS)
    import SundeckCore
    import SwiftUI

    /// Today's water-blue band (docs/design/2026-12-13-today-header.md, section 1): one flat band
    /// across the full width, from the top of the screen (behind the status bar and the navigation
    /// bar) down to 44 pt into the white card. Drawn behind the page's scroll view and moved with
    /// the scroll, so it scrolls away with the page and stretches when the page is pulled down
    /// (the refresh spinner, which sits behind the page's content, stays visible).
    ///
    ///     ScrollView { … }
    ///         .background { TodayBand(bottom: cardTop + TodayBand.overlap, scroll: bandScroll) }
    ///         .background(Color.bg)
    ///         .onScrollGeometryChange(for: CGFloat.self) { TodayBand.offset($0, bottom: …) }
    ///             action: { bandScroll.offset = $1 }
    struct TodayBand: View {
        /// The page's coordinate space, which `bottom` is measured in.
        nonisolated static let space = "todayPage"
        /// How far the band reaches into the white card.
        static let overlap: CGFloat = 44
        /// The band's bottom in the page's content (`space`), unscrolled.
        var bottom: CGFloat
        /// The page's scroll, read only here: the band redraws as the page scrolls, the page and
        /// its bar don't.
        var scroll: TodayBandScroll

        var body: some View {
            GeometryReader { geo in
                // Where the page's content starts on screen, whether or not the scroll view
                // reaches under the bars.
                let frame = geo.frame(in: .global)
                let contentTop = frame.minY + geo.safeAreaInsets.top
                Color.water
                    .frame(width: frame.width, height: max(0, contentTop + bottom - scroll.offset))
                    .overlay { TodayBandStripes().fill(Color.white.opacity(0.045)) }
                    .clipped()
                    .offset(y: -frame.minY)
            }
            .accessibilityHidden(true)
        }

        /// The page's scroll offset as the band uses it: past the band's bottom (with room for the
        /// bars above the content) the band is gone, so scrolling further down writes nothing.
        nonisolated static func offset(_ geometry: ScrollGeometry, bottom: CGFloat) -> CGFloat {
            min(geometry.contentOffset.y + geometry.contentInsets.top, bottom + geometry.contentInsets.top + 200)
        }
    }

    /// The band's two faint diagonal stripes (owner, 2026-12-13): white at 4.5% on the blue, in
    /// both appearances, slanted like CSS `skewX(-28deg)` so each edge leans right going up.
    /// Measured at the band's bottom edge, where the stripes start at 30% and 62% of the width
    /// and are 20% and 36% wide; they run the band's full height and the band clips them.
    struct TodayBandStripes: Shape {
        /// (start, width) as fractions of the band's width, at its bottom edge.
        static let stripes: [(start: CGFloat, width: CGFloat)] = [(0.30, 0.20), (0.62, 0.36)]
        /// tan 28°: how far an edge shifts right per point of height.
        static let slant = CGFloat(tan(28 * Double.pi / 180))

        func path(in rect: CGRect) -> Path {
            let shift = rect.height * Self.slant
            var path = Path()
            for stripe in Self.stripes {
                let left = rect.minX + rect.width * stripe.start
                let right = left + rect.width * stripe.width
                path.move(to: CGPoint(x: left, y: rect.maxY))
                path.addLine(to: CGPoint(x: right, y: rect.maxY))
                path.addLine(to: CGPoint(x: right + shift, y: rect.minY))
                path.addLine(to: CGPoint(x: left + shift, y: rect.minY))
                path.closeSubpath()
            }
            return path
        }
    }

    /// How far Today's page has scrolled, for its band alone.
    @MainActor @Observable
    final class TodayBandScroll {
        var offset: CGFloat = 0
    }

    /// Whose Day without its own row (docs/design/2026-12-13-today-header.md, section 3): one pill
    /// at the trailing edge of the date's row, level with the date (owner, 2026-12-13: website
    /// "option 2"), the tech's dot, "Me" or their name, and a down chevron. It opens an iOS
    /// pull-down menu of the techs in the Schedule's order, names only, the shown one checked. A
    /// 36 pt capsule in a 44 pt tap area, 176 pt wide at most (a long name is cut short) and flush
    /// with the trailing margin, in line with the card's edge, however short the name: white at
    /// 18% with white text on the band, the tinted fill with body text on the gray page. Owners
    /// and admins with more than one tech only; techs see their own day.
    struct WhoseDayMenu: View {
        var day: TodayDay
        /// On the water-blue band.
        var onBand: Bool
        var pick: (String) -> Void
        /// How far the 44 pt tap area reaches above and below a 20 pt row (the date's line), so
        /// the pill adds no height to it (owner, 2026-12-13).
        static let overhang: CGFloat = 12

        private func label(_ id: String) -> String { id == day.ctx.userId ? "Me" : day.name(id) }

        var body: some View {
            let shown = label(day.techId)
            Menu {
                Picker(selection: Binding(get: { day.techId }, set: { pick($0) })) {
                    ForEach(day.techs, id: \.id) { tech in
                        Text(label(tech.id)).tag(tech.id)
                    }
                } label: {
                    EmptyView()
                }
                .pickerStyle(.inline)
            } label: {
                HStack(spacing: 6) {
                    if let color = day.techs.first(where: { $0.id == day.techId })?.color {
                        TechDot(color: color)
                    }
                    Text(shown)
                        .lineLimit(1)
                        .truncationMode(.tail)
                    Image(systemName: "chevron.down")
                        .font(.system(size: 13, weight: .semibold))
                        .accessibilityHidden(true)
                }
                .textRole(.secondary)
                .fontWeight(.medium)
                .foregroundStyle(onBand ? Color.white : Color.text)
                .padding(.horizontal, 14)
                .frame(minHeight: 36)
                .background(Capsule().fill(onBand ? Color.white.opacity(0.18) : Color.tinted))
                .frame(minHeight: minTarget)
                .contentShape(Rectangle())
                // Trailing, so a short name ("Me") doesn't float in the middle of the slot; the
                // tap area is the capsule's 44 pt band, not the empty slot beside it.
                .frame(maxWidth: 176, alignment: .trailing)
            }
            .menuStyle(.button)
            .buttonStyle(.plain)
            .accessibilityLabel("Whose day: \(shown)")
        }
    }
#endif
