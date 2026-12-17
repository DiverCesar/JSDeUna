export default {
  testEnvironment: 'node',
  transform: {},
  testMatch: ['**/tests/**/*.test.js'],
  modulePathIgnorePatterns: ['<rootDir>/out/', '<rootDir>/performance/reporte_html/'],
  setupFiles: ['./tests/setupEnv.cjs'],
  collectCoverageFrom: ['src/**/*.js'],
  coverageReporters: ['text', 'lcov'],
  coverageDirectory: 'coverage',
  maxWorkers: 1,
  verbose: true,
  testTimeout: 20000
};
