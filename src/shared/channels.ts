export const Channels = {
  // Control window to main
  getState: 'control:get-state',
  selectWall: 'control:select-wall',
  addFiles: 'control:add-files',
  addSite: 'control:add-site',
  addWindow: 'control:add-window',
  getPictures: 'control:get-pictures',
  removeEntry: 'control:remove-entry',
  moveEntry: 'control:move-entry',
  previewEntry: 'control:preview-entry',
  preparePattern: 'control:prepare-pattern',
  clearPreview: 'control:clear-preview',
  show: 'control:show',
  showNext: 'control:show-next',
  hide: 'control:hide',
  black: 'control:black',
  restore: 'control:restore',
  stop: 'control:stop',
  setSettings: 'control:set-settings',
  seek: 'control:seek',
  siteAction: 'control:site-action',
  slideAction: 'control:slide-action',
  setSiteBounds: 'control:set-site-bounds',
  controlReport: 'control:report',
  // Main to control window
  state: 'control:state',
  playbackTime: 'control:playback-time',
  snapshot: 'control:snapshot',
  // Output window to main
  getOutputState: 'output:get-state',
  outputReport: 'output:report',
  reportTime: 'output:report-time',
  // Main to output window
  outputState: 'output:state',
  outputSeek: 'output:seek'
} as const
