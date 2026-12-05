import json
import logging
import traceback
from datetime import datetime, timezone

class JSONFormatter(logging.Formatter):
    def format(self, record):
        log_record = {
            "timestamp": datetime.fromtimestamp(record.created, tz=timezone.utc).isoformat(),
            "level": record.levelname,
            "message": record.getMessage(),
            "logger_name": record.name,
        }
        
        # Extract fields from record.__dict__ that are not standard LogRecord attributes
        standard_attrs = {
            'args', 'asctime', 'created', 'exc_info', 'exc_text', 'filename',
            'funcName', 'id', 'levelname', 'levelno', 'lineno', 'module',
            'msecs', 'message', 'msg', 'name', 'pathname', 'process',
            'processName', 'relativeCreated', 'stack_info', 'thread', 'threadName',
            'taskName'
        }
        
        extra_attrs = {k: v for k, v in record.__dict__.items() if k not in standard_attrs}
        log_record.update(extra_attrs)
            
        if record.exc_info:
            log_record["exception"] = redacted_exception(record.exc_info)

        return json.dumps(log_record, default=str)


def redacted_exception(exc_info) -> str:
    """Exception type and stack frames (file, line, function) without any exception message.

    Messages can carry request values (validation errors quote input, engine errors can embed clinical values),
    and third-party loggers (Starlette, uvicorn) attach exc_info for unhandled errors. The frames are enough to
    locate a fault; the message is never written (CV-05).
    """
    exc_type, exc_value, tb = exc_info
    frames = traceback.extract_tb(tb)
    lines = [f'  File "{f.filename}", line {f.lineno}, in {f.name}' for f in frames]
    chain = []
    cause = exc_value.__cause__ or exc_value.__context__ if exc_value is not None else None
    while cause is not None and len(chain) < 5:
        chain.append(type(cause).__name__)
        cause = cause.__cause__ or cause.__context__
    name = exc_type.__name__ if exc_type else "Exception"
    suffix = f" (caused by {' <- '.join(chain)})" if chain else ""
    return "Traceback (message redacted):\n" + "\n".join(lines) + f"\n{name}{suffix}"

def setup_logging():
    logger = logging.getLogger()
    
    # Remove existing handlers
    for handler in logger.handlers[:]:
        logger.removeHandler(handler)
        
    import sys
    handler = logging.StreamHandler(sys.stdout)
    handler.setFormatter(JSONFormatter())
    
    logger.addHandler(handler)
    logger.setLevel(logging.INFO)
    
    # Configure uvicorn loggers to use JSON format as well
    for logger_name in ("uvicorn", "uvicorn.access", "uvicorn.error"):
        uv_logger = logging.getLogger(logger_name)
        uv_logger.handlers = [handler]
        uv_logger.propagate = False
