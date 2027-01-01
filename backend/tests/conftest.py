"""Tests use their own empty storage folder, never the real one."""

import os
import tempfile

os.environ["DATAGALAXY_STORAGE"] = tempfile.mkdtemp(prefix="datagalaxy-test-")
