import nextJest from 'next/jest.js'

const createJestConfig = nextJest({
  dir: './',
})

const config = {
  modulePathIgnorePatterns: ['<rootDir>/.next/'],
  setupFilesAfterEnv: ['<rootDir>/jest.setup.ts'],
  testEnvironment: 'jest-environment-jsdom',
  // three is ES-module only (its CommonJS entry is a deprecated re-export). Point Jest at the ES build, which is
  // transformed below, so the 3D engine tests use real three.js geometry and OrbitControls instead of stand-ins.
  moduleNameMapper: {
    '^three$': '<rootDir>/node_modules/three/build/three.module.js',
  },
}

const jestConfig = createJestConfig(config)

const jestConfigWithThree = async () => {
  const resolved = await jestConfig()
  // Transform three as well; everything else in node_modules stays untransformed, as next/jest decides.
  resolved.transformIgnorePatterns = resolved.transformIgnorePatterns?.map((pattern) =>
    pattern.replace('(?!(geist|', '(?!(three|geist|')
  )
  return resolved
}

export default jestConfigWithThree
