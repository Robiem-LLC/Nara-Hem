# The published Nära Hem server image, started by a script that reads the add-on's options.
FROM ghcr.io/robiem-llc/nara-hem:latest
# TEMPORARY, for testing before a release has the Home Assistant API: this commit's server code
# and web app laid over the image. Remove these three lines and overlay.py before merging.
ARG NARAHEM_SOURCE=https://codeload.github.com/Robiem-LLC/Nara-Hem/tar.gz/60bca0af54ea1240e6237150c5abf2b07817aa70
COPY overlay.py /tmp/overlay.py
RUN python /tmp/overlay.py "$NARAHEM_SOURCE" && rm /tmp/overlay.py
COPY run.py /usr/local/bin/narahem-addon
ENTRYPOINT ["python", "/usr/local/bin/narahem-addon"]
CMD ["uvicorn", "narahem.app:create_app", "--factory", "--host", "0.0.0.0", "--port", "8080", "--no-access-log", "--no-proxy-headers", "--limit-concurrency", "16"]
