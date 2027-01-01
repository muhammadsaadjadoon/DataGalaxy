# Data

The four samples are in `backend/samples`. `scripts/prepare_data.py` builds the first three from their sources.

| File | Rows | Columns | Label | Source |
|---|---:|---:|---|---|
| `clothes.parquet` | 6,000 | 784 | `kind`, ten kinds | [Fashion-MNIST](https://github.com/zalandoresearch/fashion-mnist), Zalando Research, MIT licence. 600 pictures of every kind from the official test part. |
| `digits.parquet` | 1,797 | 64 | `digit`, 0 to 9 | [Optical Recognition of Handwritten Digits](https://archive.ics.uci.edu/dataset/80), UCI Machine Learning Repository, CC BY 4.0. The part that comes with scikit-learn. |
| `beans.parquet` | 13,611 | 16 | `bean`, seven kinds | [Dry Bean](https://archive.ics.uci.edu/dataset/602/dry+bean+dataset), UCI Machine Learning Repository, CC BY 4.0. |
| `deposits.parquet` | 16,000 | 19 | `subscribed`, yes or no | [Bank Marketing](https://archive.ics.uci.edu/dataset/222/bank+marketing), UCI Machine Learning Repository, CC BY 4.0. A random sample. |

**Deposits.** The length of the call was removed, because it is only known when the call is over.

Please cite:

- H. Xiao, K. Rasul, R. Vollgraf (2017). Fashion-MNIST: a Novel Image Dataset for Benchmarking Machine Learning Algorithms. arXiv 1708.07747.
- M. Koklu, I. A. Ozkan (2020). Multiclass classification of dry beans using computer vision and machine learning techniques. Computers and Electronics in Agriculture 174.
- S. Moro, P. Cortez, P. Rita (2014). A Data-Driven Approach to Predict the Success of Bank Telemarketing. Decision Support Systems 62.
