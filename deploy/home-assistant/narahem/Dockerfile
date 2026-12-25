# The published Nära Hem server image (main branch releases), started by a script that reads
# the add-on's options. The dev add-on (../narahem-dev) is the same on the :dev image.
FROM ghcr.io/robiem-llc/nara-hem:latest
COPY run.py /usr/local/bin/narahem-addon
ENTRYPOINT ["python", "/usr/local/bin/narahem-addon"]
CMD ["uvicorn", "narahem.app:create_app", "--factory", "--host", "0.0.0.0", "--port", "8080", "--no-access-log", "--no-proxy-headers", "--limit-concurrency", "16"]
