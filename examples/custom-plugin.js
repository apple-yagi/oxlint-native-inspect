// A minimal local ESLint-style plugin used to exercise the meta.name path.
export default {
  meta: { name: 'my-custom' },
  rules: {
    'no-foo': {
      create() {
        return {};
      },
    },
  },
};
