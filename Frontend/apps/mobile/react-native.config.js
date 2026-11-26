// Native libraries installed only as peer dependencies of expo-router's drawer, which this app
// doesn't use. Leaving them out of the Android build skips their C++ code: faster builds, and
// no Windows path-length failures from their deep source folders.
const unused = { platforms: { android: null, ios: null } }

module.exports = {
  dependencies: {
    'react-native-gesture-handler': unused,
    'react-native-reanimated': unused,
    'react-native-worklets': unused,
  },
}
