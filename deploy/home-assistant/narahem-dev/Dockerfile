# The Nära Hem server image from the dev branch, started by a script that reads the add-on's
# options. Rebuilding the add-on fetches the newest :dev image.
FROM ghcr.io/robiem-llc/nara-hem:dev
COPY run.py /usr/local/bin/narahem-addon
ENTRYPOINT ["python", "/usr/local/bin/narahem-addon"]
CMD ["uvicorn", "narahem.app:create_app", "--factory", "--host", "0.0.0.0", "--port", "8080", "--no-access-log", "--no-proxy-headers", "--limit-concurrency", "16"]
