export enum Commands {
  hideSecrets = 'cloak.hideSecrets',
  showSecrets = 'cloak.showSecrets',
  toggleSecrets = 'cloak.toggleSecrets',
  restoreDefaultScopes = 'cloak.restoreDefaultScopes'
}

export enum Settings {
  HideComments = 'hideComments',
  EnvironmentKeys = 'environmentKeys',
  EnvironmentComments = 'environmentComments',
  Files = 'files',
  FileKeys = 'fileKeys'
}

export enum Sections {
  cloakSection = 'cloak',
  editorTokenColorCustomizationSection = 'editor.tokenColorCustomizations'
}

export enum TextMateRulesNames {
  envKeys = 'envKeys',
  envComments = 'envComments'
}

export enum TextMateScopeDefaults {
  envKeys = 'source.dotenv,property.value.dotenv,property.value.dotenv comment.line.dotenv,string.quoted.double.dotenv,string.quoted.single.dotenv,constant.numeric.dotenv,constant.character.escape.dotenv,variable.interpolation.dotenv,keyword.interpolation.begin.dotenv,keyword.interpolation.end.dotenv,source.env,string.quoted.double.env,string.quoted.single.env,constant.numeric.env,constant.language.env,constant.character.escape.env,variable.other.env,keyword.other.env,keyword.other.template.begin.env,keyword.other.template.end.env,string.quoted.single.ini,constant.numeric.ini,string.quoted.double.ini',
  envComments = 'comment.line.dotenv,comment.line.number-sign.env,comment.line.number-sign.ini',
}
