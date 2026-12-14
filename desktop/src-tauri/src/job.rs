//! Keeps every process an engine script starts (Python, FFmpeg, Chrome) tied to its task.
//!
//! On Windows each task runs in a Job Object that kills its whole process tree when the task is
//! stopped, when the task's handle closes after the script exits, or when the app itself exits or
//! crashes. Without it, stopping `node` would leave its children running.

use std::process::{Child, Command};

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

/// Starts console programs without flashing a console window.
pub fn hide_window(command: &mut Command) {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        command.creation_flags(CREATE_NO_WINDOW);
    }
    #[cfg(not(windows))]
    let _ = command;
}

#[cfg(windows)]
mod imp {
    use std::os::windows::io::AsRawHandle;
    use std::process::Child;
    use windows_sys::Win32::Foundation::{CloseHandle, HANDLE};
    use windows_sys::Win32::System::JobObjects::{
        AssignProcessToJobObject, CreateJobObjectW, JobObjectExtendedLimitInformation, SetInformationJobObject,
        TerminateJobObject, JOBOBJECT_EXTENDED_LIMIT_INFORMATION, JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE,
    };

    pub struct ProcessTree {
        job: HANDLE,
    }

    // The handle is only passed to thread-safe Win32 calls.
    unsafe impl Send for ProcessTree {}
    unsafe impl Sync for ProcessTree {}

    impl ProcessTree {
        pub fn attach(child: &Child) -> std::io::Result<ProcessTree> {
            // SAFETY: plain Win32 calls; the handle is checked and owned by the returned value.
            unsafe {
                let job = CreateJobObjectW(std::ptr::null(), std::ptr::null());
                if job.is_null() {
                    return Err(std::io::Error::last_os_error());
                }
                let tree = ProcessTree { job };
                let mut info: JOBOBJECT_EXTENDED_LIMIT_INFORMATION = std::mem::zeroed();
                info.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
                let set = SetInformationJobObject(
                    job,
                    JobObjectExtendedLimitInformation,
                    std::ptr::from_ref(&info).cast(),
                    std::mem::size_of::<JOBOBJECT_EXTENDED_LIMIT_INFORMATION>() as u32,
                );
                if set == 0 {
                    return Err(std::io::Error::last_os_error());
                }
                if AssignProcessToJobObject(job, child.as_raw_handle() as HANDLE) == 0 {
                    return Err(std::io::Error::last_os_error());
                }
                Ok(tree)
            }
        }

        /// Stops the script and everything it started.
        pub fn kill(&self) {
            // SAFETY: the handle is valid until drop.
            unsafe {
                TerminateJobObject(self.job, 1);
            }
        }
    }

    impl Drop for ProcessTree {
        fn drop(&mut self) {
            // SAFETY: closing the last handle kills any process still in the job.
            unsafe {
                CloseHandle(self.job);
            }
        }
    }
}

#[cfg(not(windows))]
mod imp {
    use std::process::{Child, Command};

    pub struct ProcessTree {
        pid: u32,
    }

    impl ProcessTree {
        pub fn attach(child: &Child) -> std::io::Result<ProcessTree> {
            Ok(ProcessTree { pid: child.id() })
        }

        pub fn kill(&self) {
            let _ = Command::new("kill").args(["-KILL", &self.pid.to_string()]).status();
        }
    }
}

pub use imp::ProcessTree;

/// Ties a freshly started child to a process tree; on failure the child is killed.
pub fn attach(child: &mut Child) -> Result<ProcessTree, String> {
    ProcessTree::attach(child).map_err(|error| {
        let _ = child.kill();
        format!("Could not track the script's processes: {error}")
    })
}
