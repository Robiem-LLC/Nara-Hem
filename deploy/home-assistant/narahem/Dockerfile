# The published Nära Hem server image, started by a script that reads the add-on's options.
FROM ghcr.io/robiem-llc/nara-hem:latest
COPY run.py /usr/local/bin/narahem-addon
ENTRYPOINT ["python", "/usr/local/bin/narahem-addon"]
CMD ["uvicorn", "narahem.app:create_app", "--factory", "--host", "0.0.0.0", "--port", "8080", "--no-access-log", "--no-proxy-headers", "--limit-concurrency", "16"]
