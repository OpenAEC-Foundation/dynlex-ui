#!/usr/bin/env python3
"""Exercise the native window lifecycle as an installed-library client on Xvfb."""
import argparse
from contextlib import contextmanager
import json
from pathlib import Path
import resource
import shutil
import subprocess
import sys
import tempfile
import time

from native_ui_test import (click, close_window, image_region, named_window, private_display_environment,
                            screenshot, window_geometry, window_is_visible, x11_library)


IMPORTS = 'import ui/window.dl\n'
HELLO = '''window Hello window:
    label "Hello from DynLex UI!"

set instance to an instance of Hello window
run instance
'''
SAMPLES = '''
window Default fonts:
    label "iiiiiiiiiiiiiiiiiiii"
    heading "iiiiiiiiiiiiiiiiiiii"

window Custom fonts:
    label "iiiiiiiiiiiiiiiiiiii"
    heading "iiiiiiiiiiiiiiiiiiii"
    toolbar:
        button "Finish"
    style:
        the window opens at 512 by 384 pixels
        the regular font is @monospace_family@
        the bold font file is "custom.ttf"
    code:
        when the "Finish" button is clicked:
            request close of this window

window Missing named fonts:
    label "iiiiiiiiiiiiiiiiiiii"
    heading "iiiiiiiiiiiiiiiiiiii"
    style:
        the regular font is "DynLex Test Missing Family 4319"
        the bold font is "DynLex Test Missing Family 4319"

set standard to an instance of Default fonts
run standard
set custom to an instance of Custom fonts
run custom
set missing to an instance of Missing named fonts
run missing
'''


INVALID = '''
window Empty font:
    style:
        the regular font file is ""

window Missing font:
    style:
        the bold font file is "absent.ttf"

window Corrupt font:
    style:
        the regular font file is "corrupt.ttf"

set requested to the argument at 0 in (the command line arguments)
set description to Empty font
if requested = "missing":
    set description to Missing font
else if requested = "corrupt":
    set description to Corrupt font
set instance to an instance of description
run instance
'''


def install_test_package(project, client):
    metadata = json.loads((project / 'dynlex-package.json').read_text())
    name = metadata['name']
    root = Path('.dynlex/packages') / name
    (client / root).mkdir(parents=True)
    for directory in ['ui', 'platform', 'assets']:
        shutil.copytree(project / directory, client / root / directory)
    request = {'ui': {'path': str(project)}}
    (client / 'dynlex.json').write_text(json.dumps({'schema': 1, 'dependencies': request}))
    entry = {'root': root.as_posix(), 'exports': metadata['exports'], 'dependencies': {}}
    lock = {'schema': 1, 'requests': request, 'dependencies': {'ui': name}, 'packages': {name: entry}}
    (client / 'dynlex.lock').write_text(json.dumps(lock))


def compile_client(compiler, client, name, source):
    entry = client / f'{name}.dl'
    entry.write_text(IMPORTS + '\n' + source)
    output = client / f'{name}.out'
    subprocess.run([compiler, entry, '--no-incremental', '-O0', '-o', output], cwd=client, check=True, timeout=180)
    return output


@contextmanager
def launch(path, directory):
    app = subprocess.Popen([path], cwd=directory, stdout=subprocess.PIPE,
                           stderr=subprocess.PIPE, text=True)
    try:
        yield app
    finally:
        if app.poll() is None:
            app.kill()
            app.wait(timeout=5)


def wait_window(x, display, root, app, title, size):
    deadline = time.monotonic() + 15
    while time.monotonic() < deadline:
        if app.poll() is not None:
            raise RuntimeError(f'{title!r} exited before painting: {app.communicate()}')
        window = named_window(x, display, root, title)
        if window is not None and window_is_visible(x, display, window):
            actual = window_geometry(x, display, window)[2:]
            assert actual == size, (title, actual, size)
            image = screenshot(x, display, window, 400, 240)
            try:
                regular = text_width(image, 32, 25)
                if regular:
                    return window, regular, text_width(image, 80, 36)
            finally:
                x.XDestroyImage(image)
        time.sleep(0.05)
    raise RuntimeError(f'{title!r} did not paint its label')


def text_width(image, top, height):
    width = image.contents.width
    pixels = image_region(image, 0, top, width, height)
    background = pixels[:3]
    columns = [index % width for index in range(width * height)
               if pixels[index * 4:index * 4 + 3] != background]
    return max(columns) - min(columns) + 1 if columns else 0


def expect_exit(app):
    output, errors = app.communicate(timeout=10)
    assert (app.returncode, output, errors) == (0, '', ''), (app.returncode, output, errors)


def drive(client, directory):
    resource.setrlimit(resource.RLIMIT_CORE, (0, 0))
    x = x11_library()
    display = x.XOpenDisplay(None)
    if not display:
        raise RuntimeError('The private X display is unavailable')
    try:
        root = x.XDefaultRootWindow(display)
        with launch(client / 'hello.out', directory) as app:
            hello, _, _ = wait_window(x, display, root, app, b'Hello window', (800, 600))
            close_window(x, display, hello)
            expect_exit(app)

        with launch(client / 'samples.out', directory) as app:
            standard, regular, bold = wait_window(x, display, root, app, b'Default fonts', (800, 600))
            assert bold > 0, 'The default bold text did not render'
            close_window(x, display, standard)
            custom, custom_regular, custom_bold = wait_window(x, display, root, app, b'Custom fonts', (512, 384))
            assert named_window(x, display, root, b'Default fonts') is None, 'The first native window survived close'
            assert custom_regular > 1.4 * regular and custom_bold > 1.4 * bold, (
                regular, bold, custom_regular, custom_bold)
            click(x, display, root, custom, 68, 164)
            missing, missing_regular, missing_bold = wait_window(x, display, root, app, b'Missing named fonts', (800, 600))
            assert (missing_regular, missing_bold) == (regular, bold), (
                regular, bold, missing_regular, missing_bold)
            close_window(x, display, missing)
            expect_exit(app)

        for name, message in [('empty', 'A UI font file path must not be empty'),
                              ('missing', "Loading native UI font 'absent.ttf' failed during FT_New_Face"),
                              ('corrupt', "Loading native UI font 'corrupt.ttf' failed during FT_New_Face")]:
            result = subprocess.run([client / 'invalid.out', name], cwd=directory, capture_output=True,
                                    text=True, timeout=15)
            assert result.returncode and message in result.stdout + result.stderr, result
    finally:
        x.XCloseDisplay(display)
    print('Native window defaults, custom fonts, invalid choices and owned cleanup passed.', flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('project', type=Path)
    parser.add_argument('compiler', type=Path)
    parser.add_argument('--drive', nargs=2, type=Path, metavar=('CLIENT', 'RUN_DIRECTORY'))
    args = parser.parse_args()
    if args.drive:
        drive(*args.drive)
        return
    project, compiler = args.project.resolve(), args.compiler.resolve()
    xvfb = shutil.which('xvfb-run')
    if not xvfb:
        parser.error('Native window tests require xvfb-run')
    with tempfile.TemporaryDirectory(prefix='dynlex-ui-window-') as temporary:
        root = Path(temporary)
        client, directory = root / 'client', root / 'run'
        directory.mkdir()
        install_test_package(project, client)
        match_tool = shutil.which('fc-match')
        if not match_tool:
            parser.error('Native window font tests require the Fontconfig fc-match command')
        family, path = subprocess.check_output(
            [match_tool, '-f', '%{family[0]}\n%{file}', 'monospace'], text=True, timeout=5).splitlines()
        shutil.copy2(path, directory / 'custom.ttf')
        samples = SAMPLES.replace('@monospace_family@', json.dumps(family, ensure_ascii=False))
        (directory / 'corrupt.ttf').write_text('not a font')
        compile_client(compiler, client, 'hello', HELLO)
        compile_client(compiler, client, 'samples', samples)
        compile_client(compiler, client, 'invalid', INVALID)
        subprocess.run([xvfb, '-a', '-s', '-screen 0 1100x760x24', sys.executable, Path(__file__).resolve(),
                        project, compiler, '--drive', client, directory],
                       env=private_display_environment(), check=True, timeout=90)


if __name__ == '__main__':
    main()
