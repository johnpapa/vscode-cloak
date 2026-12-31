import { getExtension, ISettings, Settings, TextMateScopeDefaults } from '../../../models';
import {
  getHideComments,
  getEnvironmentKeys,
  getEnvironmentComments,
  getFiles,
  readConfiguration,
  updateEnvironmentKeys,
  updateEnvironmentComments,
  updateHideComments,
  updateFiles,
  updateFileKeys,
} from '../../../configuration';

export async function setupTestSuite(
  // extension: vscode.Extension<any> | undefined,
  originalValues: ISettings,
) {
  const extension = getExtension();

  // Save the original values
  originalValues.hideComments = getHideComments();
  originalValues.environmentKeys = getEnvironmentKeys();
  originalValues.environmentComments = getEnvironmentComments();
  originalValues.files = getFiles();
  originalValues.fileKeys = readConfiguration<string>(Settings.FileKeys, '');

  // Set the test values
  await updateEnvironmentKeys(TextMateScopeDefaults.envKeys);
  await updateEnvironmentComments(TextMateScopeDefaults.envComments);
  await updateHideComments(false);
  return extension;
}

export async function teardownTestSuite(originalValues: ISettings) {
  // put back the original settings
  await updateEnvironmentKeys(originalValues.environmentKeys);
  await updateEnvironmentComments(originalValues.environmentComments);
  await updateHideComments(originalValues.hideComments);
  await updateFiles(originalValues.files);
  await updateFileKeys(originalValues.fileKeys);
}
