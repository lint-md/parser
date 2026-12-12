module.exports = {
  preset: 'ts-jest',
  transform: {
    '^.+\\.tsx?$': [
      'ts-jest',
      {
        tsconfig: {
          types: ['jest', 'node'],
        },
      },
    ],
  },
  collectCoverage: false,
  testRegex: '(./__tests__/.*\\.(test|spec))\\.ts$',
  testPathIgnorePatterns: ['/node_modules/', '<rootDir>/__tests__/unit/'],
  collectCoverageFrom: ['src/**/*.ts'],
  coverageDirectory: '<rootDir>/coverage/',
  testEnvironment: 'node',
  snapshotFormat: {
    escapeString: false,
    printBasicPrototype: false,
  },
};
