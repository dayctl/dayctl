export function vitestExecutedCount(report) {
  return (report.testResults ?? []).reduce(
    (count, file) =>
      count +
      (file.assertionResults ?? []).filter((test) => ["passed", "failed"].includes(test.status))
        .length,
    0,
  );
}

export function vitestFailures(report) {
  return (report.testResults ?? []).flatMap((file) => {
    const failures = (file.assertionResults ?? [])
      .filter((test) => test.status === "failed")
      .map((test) => ({
        file: file.name,
        title: test.fullName ?? test.title,
        errors: test.failureMessages ?? [],
      }));

    if (file.status === "failed" && failures.length === 0) {
      failures.push({
        file: file.name,
        title: file.name,
        errors: [file.message || "Test suite failed."],
      });
    }

    return failures;
  });
}
