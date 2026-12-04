import { packager } from '@electron/packager'
const [dir] = await packager({
  dir: '.', name: 'Course Notes', out: 'dist', overwrite: true, platform: 'darwin', arch: process.arch, icon: 'assets/icon.icns', asar: true, prune: false,
  appBundleId: 'local.coursenotes.app', appCategoryType: 'public.app-category.education',
  // Everything is bundled into out/, so node_modules stays behind. The calendar helper runs from Resources.
  ignore: (p) => !!p && !/^\/(out(\/|$)|package\.json$)/.test(p) || /\.map$|\.test\.|calendar-helper$/.test(p),
  extraResource: ['out/calendar-helper'],
  extendInfo: {
    NSCalendarsFullAccessUsageDescription: 'Course Notes reads your upcoming calendar events to fit study sessions into your free time and adds the sessions you confirm as calendar events.',
    NSCalendarsUsageDescription: 'Course Notes reads your upcoming calendar events to fit study sessions into your free time and adds the sessions you confirm as calendar events.',
  },
  osxSign: { identity: '-', identityValidation: false, optionsForFile: () => ({ hardenedRuntime: false }) },
})
console.log(dir)
