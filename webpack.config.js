//@ts-check

'use strict';

const path = require('path');

/**@type {import('webpack').Configuration}*/
const config = {
  target: 'node',
  entry: './src/extension.ts',
  output: {
    path: path.resolve(__dirname, 'dist'),
    filename: 'extension.js',
    library: {
      type: 'commonjs2',
    },
    devtoolModuleFilenameTemplate: '../[resource-path]',
  },
  devtool: 'source-map',
  // Ship the code that the tests run. The minifier changed what one condition means:
  // !(typeof a === 'object' && b) became !'object' == typeof a && b
  optimization: { minimize: false },
  externals: {
    vscode: 'commonjs vscode',
  },
  resolve: {
    extensions: ['.ts', '.js'],
  },
  module: {
    rules: [
      {
        test: /\.ts$/,
        exclude: /node_modules/,
        use: [
          {
            loader: 'ts-loader',
          },
        ],
      },
    ],
  },
};
module.exports = config;
