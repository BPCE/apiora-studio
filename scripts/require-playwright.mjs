// Playwright normally treats skipped and expected-to-fail tests as successful.
export default class RequirePlaywright {
  onBegin(_config, suite) {
    this.tests = suite.allTests();
  }

  async onEnd() {
    const incomplete = this.tests.filter(
      ({ results }) => results.length !== 1 || results[0].status !== "passed",
    );
    if (!this.tests.length || incomplete.length) {
      console.error(
        "Expected one pass per test",
        incomplete.map((test) => test.titlePath().join(" > ")),
      );
      return { status: "failed" };
    }
  }
}
