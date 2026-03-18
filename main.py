import uvicorn


def main():
    # You can run this server from your terminal with:
    #   uvicorn backend.main:app --host 0.0.0.0 --port 8000
    # Or, programmatically run as below:
    uvicorn.run("backend.main:app", host="0.0.0.0", port=8000, reload=False)


if __name__ == "__main__":
    main()
