import sys, io, json, traceback, builtins

def _primer_norm(text):
    lines = [l.rstrip() for l in str(text).replace("\r\n", "\n").split("\n")]
    while lines and lines[-1] == "":
        lines.pop()
    return "\n".join(lines)

def _primer_no_input(*args, **kwargs):
    raise RuntimeError("input() can't ask you for text here. Put the value straight into a variable instead.")

def _primer_run(code, tests_json):
    out = io.StringIO()
    saved = sys.stdout, sys.stderr
    sys.stdout = out
    sys.stderr = out
    ns = {"__name__": "__main__", "__builtins__": builtins, "input": _primer_no_input}
    err = None
    try:
        compiled = compile(code, "<your code>", "exec")
        exec(compiled, ns)
    except SyntaxError as e:
        err = {"type": type(e).__name__, "message": str(e.msg), "line": e.lineno}
    except BaseException as e:
        line = None
        for frame in traceback.extract_tb(e.__traceback__):
            if frame.filename == "<your code>":
                line = frame.lineno
        err = {"type": type(e).__name__, "message": str(e), "line": line}
    finally:
        sys.stdout, sys.stderr = saved
    stdout = out.getvalue()
    result = {"stdout": stdout, "error": err}
    if tests_json:
        tests = json.loads(tests_json)
        # The output is the source of truth: when an expected output exists, matching it
        # is what counts. Asserts are reported separately so graders can treat them as
        # secondary. "failures" combines both, for strict checks of model answers.
        failures, assert_failures, stdout_ok = [], [], None
        expected = tests.get("stdout")
        if err is None:
            if expected is not None:
                stdout_ok = _primer_norm(stdout) == _primer_norm(expected)
                if not stdout_ok:
                    failures.append("The printed output doesn't match what's expected.")
            for check in tests.get("asserts", []) or []:
                try:
                    ok = bool(eval(check["code"], ns))
                except Exception:
                    ok = False
                if not ok:
                    assert_failures.append(check["message"])
            failures += assert_failures
        else:
            stdout_ok = False if expected is not None else None
            failures.append("Your code stopped with an error before the checks could run.")
        result["tests"] = {"failures": failures, "expectedStdout": expected, "stdoutOk": stdout_ok, "assertFailures": assert_failures}
    return json.dumps(result)
