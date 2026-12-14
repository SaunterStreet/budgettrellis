#!/usr/bin/env python3
"""Validate backup members before extraction; reject links and traversal."""
import sys, tarfile, pathlib, shutil
archive, destination = sys.argv[1:]
with tarfile.open(archive, 'r:gz') as tar:
    for member in tar.getmembers():
        path = pathlib.PurePosixPath(member.name)
        if path.is_absolute() or '..' in path.parts or not (member.isfile() or member.isdir()):
            raise SystemExit('Unsafe backup member')
    for member in tar.getmembers():
        target = pathlib.Path(destination) / member.name
        if member.isdir(): target.mkdir(parents=True, exist_ok=True)
        else:
            target.parent.mkdir(parents=True, exist_ok=True)
            with tar.extractfile(member) as source, target.open('wb') as output:
                shutil.copyfileobj(source, output)
