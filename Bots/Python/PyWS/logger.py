"""Console logger with an optional log file, mirroring NodeWS/Logger.js."""

import sys


class Logger(object):
    def __init__(self):
        self._file = None

    def start_logfile(self, filename):
        try:
            self._file = open(filename, "w")
        except IOError as exc:
            sys.stdout.write("Cannot open log file %s: %s\n" % (filename, exc))
            self._file = None

    def print(self, message):
        text = str(message)
        sys.stdout.write(text + "\n")
        sys.stdout.flush()
        if self._file is not None:
            self._file.write(text + "\n")
            self._file.flush()

    def close(self):
        if self._file is not None:
            self._file.close()
            self._file = None
