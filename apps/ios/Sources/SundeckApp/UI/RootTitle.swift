#if os(iOS)
    import SwiftUI
    import UIKit

    // MARK: - A tab's title and logo in the system navigation bar (owner, 2026-10-21)

    // The five tab pages (Today, Jobs, Schedule, Messages, More) use the system bar with a large
    // title (spec 3.1), so nothing is drawn by hand near the status bar:
    // - At rest, the bar's row sits under the status bar: the Sundeck Pro lockup on the leading
    //   edge (`ToolbarItem(placement: .topBarLeading)`), the bar's buttons on the trailing edge,
    //   in the same row; the large title under the bar, full width, then the page.
    // - Scrolled, the large title goes under the bar as iOS does, the bar takes its material and
    //   small centered title, and the logo collapses to its pin mark: the "Sundeck Pro" wordmark
    //   fades out over the first 30 points of scroll and comes back at the top (owner,
    //   2026-10-21: "just the logo (not the text) should slide down with the page").
    //
    //     ScreenScroll { PageHeader(subtitle: "Monday, October 19") }
    //         .rootTitleScroll()
    //         .rootTitle("Today")
    //
    // `.rootTitleScroll()` on the page's scroll view or list reports how far it has scrolled. The
    // logo shows only on a tab's own page (`brandInBar`, set by AppTabs); a screen pushed onto
    // the stack has the system Back button there instead.

    /// What the tab page's scroll means for its bar, shared by the bar's logo and small title.
    /// Only these two coarse values, each written when it changes, not the offset itself: the
    /// bar (and the menus in it) redraws a few times as the page leaves its top, not every frame.
    @MainActor @Observable
    final class RootTitleState {
        /// How far the bar's wordmark has faded out: 0 at the top, 1 gone (`RootTitleStep`).
        private(set) var wordmarkFade: CGFloat = 0
        /// A title drawn in the page has scrolled under the bar.
        private(set) var pastTitle = false

        /// A title drawn in the page (`rootTitle(_:inPage:)`): how far the page scrolls before the
        /// bar's small title shows, about the 34 pt title's row.
        static let pageTitleHeight = RootTitleStep.pageTitleHeight

        /// The page scrolled to a new step.
        func update(_ step: RootTitleStep) {
            if wordmarkFade != step.wordmarkFade { wordmarkFade = step.wordmarkFade }
            if pastTitle != step.pastTitle { pastTitle = step.pastTitle }
        }
    }

    /// The page's scroll offset as the bar uses it: the wordmark's fade in steps of 0.05 over
    /// `SundeckLogo.collapseDistance` (30 pt, so 1.5 pt a step), and whether a title drawn in the
    /// page has gone under the bar. Equal for every offset past both, so scrolling further down the
    /// page changes nothing.
    struct RootTitleStep: Equatable, Sendable {
        var wordmarkFade: CGFloat
        var pastTitle: Bool

        static let pageTitleHeight: CGFloat = 44
        /// The same as `SundeckLogo.collapseDistance`.
        static let collapseDistance: CGFloat = 30
        static let fadeSteps: CGFloat = 20

        init(offset: CGFloat) {
            let progress = min(1, max(0, offset / Self.collapseDistance))
            wordmarkFade = (progress * Self.fadeSteps).rounded() / Self.fadeSteps
            pastTitle = offset >= Self.pageTitleHeight
        }
    }

    extension EnvironmentValues {
        /// The bar is over Today's water-blue band (docs/design/2026-12-13-today-header.md): white
        /// status bar, white logo art and white bar buttons. Set by the page, read by the bar's
        /// items.
        @Entry var barOnBand = false
    }

    extension View {
        /// A tab root's large title, with the logo on the bar's leading edge on a tab's own page.
        /// `trailingButtons` is kept for the call sites; the system bar lays its buttons out itself.
        func rootTitle(_ title: String, trailingButtons: Int = 1) -> some View {
            modifier(RootTitleModifier(title: title))
        }

        /// A tab root whose large title is drawn in the page itself (Today, so Whose Day can sit
        /// on the title's row): the bar keeps the logo and its buttons, and shows the small title
        /// only once the page's title has scrolled under it. `inPage: false` is the usual large
        /// title.
        func rootTitle(_ title: String, inPage: Bool) -> some View {
            modifier(RootTitleModifier(title: title, inPage: inPage))
        }

        /// On the page's `ScrollView` or `List` under `.rootTitle`: reports the scroll offset, so
        /// the bar's logo collapses to its mark once the page scrolls.
        func rootTitleScroll() -> some View {
            modifier(RootTitleScroll())
        }
    }

    private struct RootTitleModifier: ViewModifier {
        var title: String
        var inPage = false
        @State private var state = RootTitleState()
        @Environment(\.brandInBar) private var brandInBar
        @Environment(\.barOnBand) private var barOnBand
        @Environment(\.colorScheme) private var scheme

        func body(content: Content) -> some View {
            content
                .navigationTitle(title)
                .navigationBarTitleDisplayMode(inPage ? .inline : .large)
                .toolbar {
                    if brandInBar {
                        ToolbarItem(placement: .topBarLeading) {
                            // On the band, the reverse art: white pin, orange dot.
                            BarLogo(state: state)
                                .environment(\.colorScheme, barOnBand ? .dark : scheme)
                        }
                        .sharedBackgroundHidden()
                    }
                    if inPage {
                        // Centered, as the large title's small title is on the other tabs; shown
                        // once the page's own title has scrolled under the bar.
                        ToolbarItem(placement: .principal) {
                            PageSmallTitle(title: title, state: state)
                        }
                    }
                }
                // White status bar and bar content over the band. iOS applies the bar's color
                // scheme (and with it the status bar's) only while the bar's background is
                // visible, so over the band it is: in the band's own water blue, so it looks the
                // same as the clear bar. Both values change in place (a modifier added or removed
                // would rebuild the page and lose its scroll position).
                .toolbarColorScheme(barOnBand ? .dark : nil, for: .navigationBar)
                .toolbarBackground(barOnBand ? .visible : .automatic, for: .navigationBar)
                .background {
                    // The water blue only while over the band; the bar's usual look otherwise.
                    if barOnBand { BandBarBackground() }
                }
                .environment(state)
                .background {
                    if keepsTitleFont {
                        TitleKeeperHost(state: state, inPage: inPage, onBand: barOnBand).frame(width: 0, height: 0)
                    }
                }
        }

        @Environment(\.keepsTitleFont) private var keepsTitleFont
    }

    /// The bar's background over Today's band: the band's water blue, with the dark color scheme
    /// (white status bar, white buttons on dark glass). In the page's background, so it comes and
    /// goes without touching the page.
    private struct BandBarBackground: View {
        var body: some View {
            Color.clear
                .toolbarBackground(Color.water, for: .navigationBar)
                .toolbarColorScheme(.dark, for: .navigationBar)
                .accessibilityHidden(true)
        }
    }

    /// The bar's small title for a page that draws its own large title (Today): the bar's title
    /// font and color, clear until the page's title has scrolled under the bar.
    private struct PageSmallTitle: View {
        var title: String
        var state: RootTitleState

        var body: some View {
            Text(title)
                .font(Font((Chrome.smallTitle[.font] as? UIFont) ?? .preferredFont(forTextStyle: .headline)))
                .foregroundStyle(Color(uiColor: (Chrome.smallTitle[.foregroundColor] as? UIColor) ?? .label))
                .lineLimit(1)
                .opacity(state.pastTitle ? 1 : 0)
                .animation(.easeOut(duration: 0.15), value: state.pastTitle)
                .accessibilityHidden(!state.pastTitle)
        }
    }

    extension EnvironmentValues {
        /// Off only in the screenshot test that shows the title without `TitleFontKeeper`.
        @Entry var keepsTitleFont = true
    }

    /// The keeper, told whether the page's own title still shows (only this redraws, and only when
    /// the title goes under the bar or comes back).
    private struct TitleKeeperHost: View {
        var state: RootTitleState
        var inPage: Bool
        var onBand: Bool

        var body: some View {
            TitleFontKeeper(hidesSmallTitle: inPage && !state.pastTitle, onBand: onBand)
        }
    }

    /// Keeps the large title in Barlow (owner, 2026-10-21: "Look at the schedule font. That was
    /// supposed to be fixed. The map opening should not change it"). The bar's fonts are set app-
    /// wide at launch (`Chrome.install`), but with the Day map open the bar drew "Schedule" in
    /// the system font. This puts the same fonts on the page's own navigation item, which wins
    /// over the bar's, each time the page lays out.
    /// On a page that draws its own title (Today), it also keeps the bar's small title clear until
    /// that title scrolls under the bar, and asks for the white status bar over Today's band.
    private struct TitleFontKeeper: UIViewControllerRepresentable {
        /// The page draws its own large title and it still shows: the bar's small title is clear.
        var hidesSmallTitle = false
        /// Over Today's band: the status bar's content is white.
        var onBand = false

        func makeUIViewController(context: Context) -> Controller { Controller() }

        func updateUIViewController(_ controller: Controller, context: Context) {
            controller.hidesSmallTitle = hidesSmallTitle
            controller.onBand = onBand
            controller.keep()
        }

        final class Controller: UIViewController {
            var hidesSmallTitle = false
            var onBand = false

            override func viewWillAppear(_ animated: Bool) {
                super.viewWillAppear(animated)
                keep()
            }

            override func viewWillLayoutSubviews() {
                super.viewWillLayoutSubviews()
                keep()
            }

            override func viewWillDisappear(_ animated: Bool) {
                super.viewWillDisappear(animated)
                // The next screen on the stack has the usual status bar and bar.
                barStyle(.default)
                if let bar = page?.navigationController?.navigationBar, bar.overrideUserInterfaceStyle != .unspecified {
                    bar.overrideUserInterfaceStyle = .unspecified
                }
            }

            /// The page's controller: the one the navigation controller holds.
            private var page: UIViewController? {
                var page: UIViewController? = self
                while let current = page, !(current.parent is UINavigationController) { page = current.parent }
                return page
            }

            /// The page's item: the controller the navigation controller holds.
            func keep() {
                guard let page else { return }
                let item = page.navigationItem
                // Written only when they differ, so a layout doesn't lay the bar out again.
                if let look = fonted(item.standardAppearance, edge: false) { item.standardAppearance = look }
                if let look = fonted(item.compactAppearance, edge: false) { item.compactAppearance = look }
                if let look = fonted(item.scrollEdgeAppearance, edge: true) { item.scrollEdgeAppearance = look }
                if let look = fonted(item.compactScrollEdgeAppearance, edge: true) {
                    item.compactScrollEdgeAppearance = look
                }
                // Only while the page is the one on screen (not under a pushed screen).
                let onTop = page.navigationController?.topViewController === page && page.view.window != nil
                barStyle(onBand && onTop ? .black : .default)
                // The bar's buttons on dark glass over the band (white "+", not a light bubble).
                if let bar = page.navigationController?.navigationBar {
                    let look: UIUserInterfaceStyle = onBand && onTop ? .dark : .unspecified
                    if bar.overrideUserInterfaceStyle != look { bar.overrideUserInterfaceStyle = look }
                }
            }

            /// A black bar style asks for the white status bar (the bar's own look is its
            /// appearance's).
            private func barStyle(_ style: UIBarStyle) {
                guard let navigation = page?.navigationController, navigation.navigationBar.barStyle != style else {
                    return
                }
                navigation.navigationBar.barStyle = style
                navigation.setNeedsStatusBarAppearanceUpdate()
            }

            /// The item's appearance with our title fonts (the app's, when it has none), and the
            /// small title clear while the page's own title shows; nil when it already has them.
            private func fonted(_ look: UINavigationBarAppearance?, edge: Bool) -> UINavigationBarAppearance? {
                let large = Chrome.largeTitle[.font] as? UIFont
                let small = Chrome.smallTitle[.font] as? UIFont
                if let look, (look.largeTitleTextAttributes[.font] as? UIFont) == large,
                    (look.titleTextAttributes[.font] as? UIFont) == small,
                    ((look.titleTextAttributes[.foregroundColor] as? UIColor) == UIColor.clear) == hidesSmallTitle
                {
                    return nil
                }
                let copy = look?.copy() ?? Chrome.appearance(edge: edge)
                copy.largeTitleTextAttributes = Chrome.largeTitle
                var title = Chrome.smallTitle
                if hidesSmallTitle { title[.foregroundColor] = UIColor.clear }
                copy.titleTextAttributes = title
                return copy
            }
        }
    }

    private struct RootTitleScroll: ViewModifier {
        @Environment(RootTitleState.self) private var state: RootTitleState?

        func body(content: Content) -> some View {
            if let state {
                // The action runs only when the step changes, not on every frame of the scroll.
                content.onScrollGeometryChange(for: RootTitleStep.self) {
                    RootTitleStep(offset: $0.contentOffset.y + $0.contentInsets.top)
                } action: { _, now in
                    state.update(now)
                }
            } else {
                content
            }
        }
    }

    /// The bar's logo: the lockup at rest, the pin mark once the page has scrolled.
    private struct BarLogo: View {
        var state: RootTitleState

        var body: some View {
            SundeckLogo(height: SundeckLogo.barHeight, wordmark: 1 - state.wordmarkFade)
        }
    }

    extension ToolbarContent {
        /// iOS 26: no Liquid Glass capsule behind the logo; it sits on the bar like a title.
        @ToolbarContentBuilder
        fileprivate func sharedBackgroundHidden() -> some ToolbarContent {
            if #available(iOS 26, *) {
                self.sharedBackgroundVisibility(.hidden)
            } else {
                self
            }
        }
    }
#endif
